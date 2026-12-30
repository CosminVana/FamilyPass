import { keyRing, managersOf, normalizeGuid, wipe } from '~/crypto';
import { ContactsError, loadContactsData, lookupPerson } from '~/hooks/useContacts';
import {
  classifyMemberError,
  type MemberActionResult,
  saveKnownVaults,
} from '~/hooks/useVaultMembers';
import { acceptedRoster, rememberVersions } from '~/hooks/useVaultSummaries';
import { api, type ThunkResult, type VaultRotationSnapshotResponse } from '~/store';

import { confirmRotation } from './confirmRotation';
import type { VaultDamage } from './damage';
import { openRememberedState } from './rememberedState';
import {
  buildRotation,
  type ReportItem,
  type RotationLimits,
  type RotationQuestion,
  type RotationRecipient,
  RotationStop,
  type RotationStopReason,
} from './rotation';

export interface StoppedRotation {
  result: 'stopped';
  reason: RotationStopReason;
  name: string;
  question?: RotationQuestion;
  damage?: VaultDamage;
}

export const stoppedBy = ({
  reason,
  personName,
  question,
  damage,
}: RotationStop): StoppedRotation => ({
  result: 'stopped',
  reason,
  name: personName,
  ...(question ? { question } : {}),
  ...(damage ? { damage } : {}),
});

export type RotationOutcome =
  | { result: 'done'; report: ReportItem[] }
  | StoppedRotation
  | { result: 'unconfirmed' }
  | { result: Exclude<MemberActionResult, 'done'> };

export const MAX_ROTATION_ATTEMPTS = 3;

const statusOf = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const RETRY = Symbol('retry');

export async function retryOnConflict<T extends { result: string } = RotationOutcome>(
  attempt: () => Promise<T | typeof RETRY>,
  max = MAX_ROTATION_ATTEMPTS,
): Promise<T | { result: 'conflict' }> {
  for (let tries = 0; tries < max; tries++) {
    const outcome = await attempt();
    if (outcome !== RETRY) return outcome;
  }
  return { result: 'conflict' };
}

export const resolveRecipients =
  (
    snapshot: VaultRotationSnapshotResponse,
  ): ThunkResult<Promise<Map<string, RotationRecipient> | RotationStop>> =>
  async (dispatch) => {
    const recipients = new Map<string, RotationRecipient>();
    for (const member of snapshot.members) {
      const id = normalizeGuid(member.userId);
      if (member.status !== 'Active' || id === normalizeGuid(keyRing.userId)) continue;
      const name = member.displayName?.trim() || member.email;
      try {
        const resolution = await dispatch(lookupPerson({ userId: id }));
        if (resolution.status !== 'found') continue;
        const person = resolution.person;
        recipients.set(id, {
          userId: id,
          name,
          email: person.email,
          encPublicKey: person.encPublicKey,
          fingerprint: person.fingerprint,
          state: person.state,
        });
      } catch (error) {
        if (error instanceof ContactsError) return new RotationStop('contactsUnavailable', '');
      }
    }
    return recipients;
  };

export const rotateVault =
  (
    vaultId: string,
    limits: RotationLimits = {},
    onStart?: (itemCount: number) => void,
  ): ThunkResult<Promise<RotationOutcome>> =>
  (dispatch) =>
    retryOnConflict(async (): Promise<RotationOutcome | typeof RETRY> => {
      let built;
      try {
        await dispatch(loadContactsData());
        const [snapshot, vaults] = await Promise.all([
          dispatch(
            api.endpoints.vaultRotation.initiate(vaultId, { subscribe: false, forceRefetch: true }),
          ).unwrap(),
          dispatch(
            api.endpoints.vaults.initiate(undefined, { subscribe: false, forceRefetch: true }),
          ).unwrap(),
        ]);
        const vault = vaults.find((v) => normalizeGuid(v.id) === normalizeGuid(vaultId));
        if (!vault) return { result: 'forbidden' };
        openRememberedState(vault, snapshot);
        onStart?.(snapshot.items.length);

        const recipients = await dispatch(resolveRecipients(snapshot));
        if (recipients instanceof RotationStop) return stoppedBy(recipients);

        await yieldToBrowser();
        built = buildRotation(vaultId, snapshot, recipients, undefined, {
          ...limits,
          personal: vault.type === 'Personal',
        });
      } catch (error) {
        if (error instanceof RotationStop) return stoppedBy(error);
        if (error instanceof ContactsError && keyRing.isUnlocked())
          return { result: 'stopped', reason: 'contactsUnavailable', name: '' };
        return { result: classifyMemberError(error) };
      }

      try {
        await dispatch(api.endpoints.rotateVault.initiate(built.request)).unwrap();
      } catch (error) {
        wipe(built.vaultKey, ...built.itemKeys.values());
        if (statusOf(error) === 409) return RETRY;
        return { result: classifyMemberError(error) };
      }

      const { newKeyVersion, rosterVersion } = built.request;
      keyRing.addVaultKey(vaultId, newKeyVersion, built.vaultKey);
      for (const [itemId, itemKey] of built.itemKeys)
        keyRing.addItemKey(vaultId, newKeyVersion, itemId, itemKey);
      keyRing.forgetKeysBefore(vaultId, newKeyVersion);
      const keyHash = keyRing.vaultKeyHash(vaultId, newKeyVersion);
      rememberVersions(
        { id: vaultId, currentKeyVersion: newKeyVersion, rosterVersion },
        keyHash,
        acceptedRoster(rosterVersion, built.roster, built.history),
      );

      const confirmed = await dispatch(confirmRotation(built.request, keyHash));
      const record = {
        keyVersion: newKeyVersion,
        rosterVersion,
        keyHash,
        managers: managersOf(built.roster),
        rosterHash: built.history.previous,
      };
      await dispatch(saveKnownVaults(new Map([[normalizeGuid(vaultId), record]]))).catch(
        () => undefined,
      );
      if (!confirmed) return { result: 'unconfirmed' };
      return { result: 'done', report: built.report };
    });

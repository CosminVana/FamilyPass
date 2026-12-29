import { keyRing, type KnownVault, normalizeGuid, toBase64 } from '~/crypto';
import {
  comparePerson,
  type Contacts,
  contactsStore,
  loadContactsData,
  lookupPerson,
  PersonKeysError,
  pinOnFirstUse,
  type ResolvedPerson,
  updateContactsData,
} from '~/hooks/useContacts';
import { hasSealedGrant, summarizeVault } from '~/hooks/useVaultSummaries';
import { api, type ThunkResult, type VaultResponse } from '~/store';

import { type GrantOutcome, grantOutcomes } from './grantOutcomes';
import {
  buildGrant,
  type ConfirmationDecision,
  confirmationDecision,
  type GrantResult,
  openVerifiedGrant,
} from './grants';

export const acceptGrant =
  (vault: VaultResponse): ThunkResult<Promise<GrantResult>> =>
  async (dispatch) => {
    if (!hasSealedGrant(vault)) return { status: 'notApplicable' };
    if (vault.type === 'Personal') return { status: 'refused', reason: 'personalVault' };
    const { id, currentKeyVersion: version, membership } = vault;
    if (!membership.grantedByUserId) return { status: 'refused', reason: 'untrustedGranter' };

    const session = contactsStore.session;
    let granter: ResolvedPerson;
    let known: KnownVault | undefined;
    try {
      const resolution = await dispatch(lookupPerson({ userId: membership.grantedByUserId }));
      if (resolution.status !== 'found') return { status: 'refused', reason: 'untrustedGranter' };
      granter = resolution.person;
      known = (await dispatch(loadContactsData())).vaults.get(normalizeGuid(id));
    } catch (error) {
      return error instanceof PersonKeysError
        ? { status: 'refused', reason: 'untrustedGranter' }
        : { status: 'failed' };
    }
    if (contactsStore.session !== session || !keyRing.isUnlocked()) return { status: 'failed' };

    const check = openVerifiedGrant(vault, granter, known);
    if (check.status !== 'accepted') return { ...check, granter };

    try {
      await dispatch(
        api.endpoints.updateOwnVaultKey.initiate({
          vaultId: id,
          encryptedVaultKey: toBase64(keyRing.wrapVaultKeyForSelf(id, version)),
          keyVersion: version,
        }),
      ).unwrap();
      return { status: 'accepted', saved: true };
    } catch {
      return { status: 'accepted', saved: false };
    }
  };

const checking = new Set<string>();

export const checkGrant =
  (vault: VaultResponse): ThunkResult<Promise<void>> =>
  async (dispatch) => {
    const session = contactsStore.session;
    const key = `${session}/${normalizeGuid(vault.id)}`;
    if (checking.has(key)) return;
    checking.add(key);
    let result: GrantResult;
    try {
      result = await dispatch(acceptGrant(vault));
    } catch {
      result = { status: 'failed' };
    } finally {
      checking.delete(key);
    }
    if (contactsStore.session === session)
      grantOutcomes.set(vault.id, { sealed: vault.membership.encryptedVaultKey, result });
  };

export function needsRecheck(
  vault: VaultResponse,
  outcome: GrantOutcome | undefined,
  pins: Contacts,
): boolean {
  if (!hasSealedGrant(vault)) return false;
  if (outcome?.sealed !== vault.membership.encryptedVaultKey) return true;
  const { result } = outcome;
  return (
    (result.status === 'needsApproval' ||
      (result.status === 'refused' && result.reason === 'granterKeysChanged')) &&
    !!result.granter &&
    comparePerson(pins, result.granter).previousPin !== result.granter.previousPin
  );
}

export const approveGrant =
  (vault: VaultResponse, granter: ResolvedPerson): ThunkResult<Promise<void>> =>
  async (dispatch) => {
    const session = contactsStore.session;
    await dispatch(
      updateContactsData((draft) => {
        if (contactsStore.session !== session) return false;
        pinOnFirstUse(draft.contacts, granter);
        const id = normalizeGuid(vault.id);
        const known = draft.vaults.get(id);
        if (known)
          draft.vaults.set(id, {
            ...known,
            managers: { ...known.managers, [granter.userId]: granter.fingerprint },
          });
      }),
    );
    await dispatch(checkGrant(vault));
  };

export interface PendingDecision {
  userId: string;
  decision: ConfirmationDecision | 'badKeys';
  delivered: boolean;
}

export const deliverPendingKeys =
  (vault: VaultResponse): ThunkResult<Promise<PendingDecision[]>> =>
  async (dispatch) => {
    if (vault.type === 'Personal') return [];
    if (vault.membership.permission !== 'Manage' || vault.membership.status !== 'Active') return [];
    const summary = summarizeVault(vault);
    if (summary.problem) return [];

    const pending = await dispatch(
      api.endpoints.pendingVaultMembers.initiate(vault.id, {
        subscribe: false,
        forceRefetch: true,
      }),
    ).unwrap();

    const decisions: PendingDecision[] = [];
    for (const member of pending) {
      if (member.status !== 'PendingKey') continue;
      const userId = normalizeGuid(member.userId);
      let resolution;
      try {
        resolution = await dispatch(lookupPerson({ userId }));
      } catch {
        decisions.push({ userId, decision: 'badKeys', delivered: false });
        continue;
      }
      if (resolution.status !== 'found' || resolution.person.isSelf) continue;
      const person = resolution.person;

      const decision = confirmationDecision(
        summary.roster,
        userId,
        person.fingerprint,
        person.state,
      );
      if (decision !== 'confirm') {
        decisions.push({ userId, decision, delivered: false });
        continue;
      }

      try {
        const grant = buildGrant(vault.id, vault.currentKeyVersion, userId, person.encPublicKey);
        await dispatch(
          api.endpoints.confirmVaultMember.initiate({
            vaultId: vault.id,
            userId,
            keyVersion: vault.currentKeyVersion,
            ...grant,
          }),
        ).unwrap();
        decisions.push({ userId, decision, delivered: true });
      } catch {
        decisions.push({ userId, decision, delivered: false });
      }
    }
    return decisions;
  };

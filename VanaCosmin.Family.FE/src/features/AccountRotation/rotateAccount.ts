import { CryptoError, deriveMasterKey, keyRing, normalizeGuid } from '~/crypto';
import {
  applyAnswer,
  type AskAboutPerson,
  openRememberedState,
  resolveRecipients,
  RETRY,
  retryOnConflict,
  RotationStop,
  stoppedBy,
  type StoppedRotation,
} from '~/features/VaultRotation';
import {
  ContactsError,
  expectedContactsVersion,
  loadContactsData,
  rememberContactsVersion,
} from '~/hooks/useContacts';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { lockAllTabs } from '~/security/otherTabs';
import { api, isTooManyRequests, type ThunkResult } from '~/store';

import {
  AccountRotationStop,
  buildAccountRotation,
  type BuiltAccountRotation,
  type ManagedVaultRotation,
} from './buildAccountRotation';
import { noteAccountRotated, planAccountRotation } from './plan';

export type AccountRotationOutcome =
  | { result: 'done' }
  | StoppedRotation
  | { result: 'vaultUnavailable' }
  | { result: 'accessDiffers' }
  | { result: 'conflict' }
  | { result: 'tooMany' }
  | { result: 'failed' };

export type AccountRotationStep = 'reading' | 'encrypting' | 'sending';

const statusOf = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

const notSaved = (error: unknown): AccountRotationOutcome => ({
  result: isTooManyRequests(error) ? 'tooMany' : 'failed',
});

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const rotateAccount =
  (
    newMasterPassword: string,
    onStep?: (step: AccountRotationStep) => void,
  ): ThunkResult<Promise<AccountRotationOutcome>> =>
  (dispatch) =>
    retryOnConflict<AccountRotationOutcome>(async () => {
      let built: BuiltAccountRotation;
      try {
        onStep?.('reading');
        await dispatch(loadContactsData());
        const expectedContacts = expectedContactsVersion();
        const [keys, vaults] = await Promise.all([
          dispatch(
            api.endpoints.accountKeys.initiate(undefined, { subscribe: false, forceRefetch: true }),
          ).unwrap(),
          dispatch(
            api.endpoints.vaults.initiate(undefined, { subscribe: false, forceRefetch: true }),
          ).unwrap(),
        ]);
        if (vaults.some((vault) => summarizeVault(vault).problem === 'accessDiffers'))
          return { result: 'accessDiffers' };
        const plan = planAccountRotation(vaults);

        for (const vault of plan.others) openRememberedState(vault, vault);

        const managed: ManagedVaultRotation[] = [];
        for (const vault of plan.managed) {
          const snapshot = await dispatch(
            api.endpoints.vaultRotation.initiate(vault.id, {
              subscribe: false,
              forceRefetch: true,
            }),
          ).unwrap();
          openRememberedState(vault, snapshot);
          const recipients = await dispatch(resolveRecipients(snapshot));
          if (recipients instanceof RotationStop) return stoppedBy(recipients);
          managed.push({
            vaultId: normalizeGuid(vault.id),
            snapshot,
            recipients,
            personal: vault.type === 'Personal',
          });
        }

        onStep?.('encrypting');
        await yieldToBrowser();
        built = await buildAccountRotation(
          { newMasterPassword, keys, plan, managed, expectedContacts },
          deriveMasterKey,
        );
      } catch (error) {
        if (error instanceof RotationStop) return stoppedBy(error);
        if (error instanceof ContactsError)
          return { result: 'stopped', reason: 'contactsUnavailable', name: '' };
        if (error instanceof AccountRotationStop)
          return error.reason === 'keysChanged'
            ? { result: 'conflict' }
            : { result: 'vaultUnavailable' };
        if (error instanceof CryptoError) return { result: 'vaultUnavailable' };
        return notSaved(error);
      }

      try {
        onStep?.('sending');
        await dispatch(api.endpoints.rotateAccountKeys.initiate(built.request)).unwrap();
      } catch (error) {
        return statusOf(error) === 409 ? RETRY : notSaved(error);
      } finally {
        built.wipe();
      }

      rememberContactsVersion(keyRing.userId, built.contactsVersion);
      noteAccountRotated();
      lockAllTabs();
      return { result: 'done' };
    });

export const rotateAccountWithQuestions =
  (
    newMasterPassword: string,
    ask: AskAboutPerson,
    onStep?: (step: AccountRotationStep) => void,
  ): ThunkResult<Promise<AccountRotationOutcome>> =>
  async (dispatch) => {
    for (;;) {
      const outcome = await dispatch(rotateAccount(newMasterPassword, onStep));
      if (outcome.result !== 'stopped' || !outcome.question) return outcome;
      const answer = await ask(outcome.question);
      if (answer === 'cancel') return outcome;
      if ((await dispatch(applyAnswer(outcome.question, answer))) !== 'done')
        return { result: 'failed' };
    }
  };

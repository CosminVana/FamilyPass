import { useCallback } from 'react';

import { keyRing } from '~/crypto';
import { useVaultActions } from '~/hooks/useVaultActions';
import { commandErrors, LOCKED_ERROR, useCreateFamilyMutation } from '~/store';

import { DEFAULT_FAMILY_VAULT } from './common';

export type CreateFamilyResult =
  | { result: 'done'; familyId: string; vaultCreated: boolean }
  | { result: 'locked' | 'invalid' | 'failed' };

const isLocked = (error: unknown) =>
  !keyRing.isUnlocked() ||
  (!!error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR);

export function useCreateFamily() {
  const [createFamily] = useCreateFamilyMutation();
  const { create: createVault } = useVaultActions();

  return useCallback(
    async (name: string): Promise<CreateFamilyResult> => {
      let familyId: string;
      try {
        familyId = (await createFamily({ name: name.trim() }).unwrap()).id;
      } catch (error) {
        if (isLocked(error)) return { result: 'locked' };
        return { result: commandErrors(error) ? 'invalid' : 'failed' };
      }
      const vault = await createVault(DEFAULT_FAMILY_VAULT, familyId);
      return { result: 'done', familyId, vaultCreated: vault.result === 'done' };
    },
    [createFamily, createVault],
  );
}

import { useCallback } from 'react';

import { keyRing, type RosterHistory, type VaultRoster, wipe } from '~/crypto';
import { forgetKnownVault } from '~/hooks/useVaultMembers';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import {
  LOCKED_ERROR,
  useAppDispatch,
  useCreateVaultMutation,
  useDeleteVaultMutation,
  useLeaveVaultMutation,
  useUpdateVaultMetadataMutation,
} from '~/store';

import { buildHandOver, buildNewVault, encryptVaultMetadata, type VaultDetails } from './common';

export type VaultActionResult = 'done' | 'locked' | 'forbidden' | 'conflict' | 'failed';

const hasStatus = (error: unknown, status: number) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === status;

function classify(error: unknown): Exclude<VaultActionResult, 'done'> {
  if (!keyRing.isUnlocked()) return 'locked';
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  if (hasStatus(error, 403) || hasStatus(error, 404)) return 'forbidden';
  if (hasStatus(error, 409)) return 'conflict';
  return 'failed';
}

export function useVaultActions() {
  const dispatch = useAppDispatch();
  const [createVault] = useCreateVaultMutation();
  const [updateMetadata] = useUpdateVaultMetadataMutation();
  const [deleteVault] = useDeleteVaultMutation();
  const [leaveVault] = useLeaveVaultMutation();

  const create = useCallback(
    async (
      details: VaultDetails,
      familyId?: string,
    ): Promise<
      | {
          result: 'done';
          vaultId: string;
          roster: VaultRoster['members'];
          history: RosterHistory;
        }
      | { result: Exclude<VaultActionResult, 'done'> }
    > => {
      let vaultKey: Uint8Array | undefined;
      try {
        const built = buildNewVault(details, familyId);
        vaultKey = built.vaultKey;
        await createVault(built.request).unwrap();
        keyRing.addVaultKey(built.request.id, 1, vaultKey);
        vaultKey = undefined;
        return {
          result: 'done',
          vaultId: built.request.id,
          roster: built.roster.members,
          history: built.history,
        };
      } catch (error) {
        return { result: classify(error) };
      } finally {
        wipe(vaultKey);
      }
    },
    [createVault],
  );

  const rename = useCallback(
    async (vault: VaultSummary, details: VaultDetails): Promise<VaultActionResult> => {
      try {
        await updateMetadata({
          vaultId: vault.id,
          encryptedMetadata: encryptVaultMetadata(vault, details),
          keyVersion: vault.currentKeyVersion,
          rowVersion: vault.rowVersion,
        }).unwrap();
        return 'done';
      } catch (error) {
        return classify(error);
      }
    },
    [updateMetadata],
  );

  const remove = useCallback(
    async (vaultId: string): Promise<VaultActionResult> => {
      try {
        await deleteVault(vaultId).unwrap();
        dispatch(forgetKnownVault(vaultId)).catch(() => undefined);
        return 'done';
      } catch (error) {
        return classify(error);
      }
    },
    [deleteVault, dispatch],
  );

  const handOver = useCallback(
    async (vault: VaultSummary, newOwnerUserId: string): Promise<VaultActionResult> => {
      try {
        await leaveVault(buildHandOver(vault, newOwnerUserId)).unwrap();
        dispatch(forgetKnownVault(vault.id)).catch(() => undefined);
        return 'done';
      } catch (error) {
        return classify(error);
      }
    },
    [leaveVault, dispatch],
  );

  return { create, rename, remove, handOver };
}

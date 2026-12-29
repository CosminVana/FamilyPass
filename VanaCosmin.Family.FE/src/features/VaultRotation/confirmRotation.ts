import { fromBase64, keyRing, normalizeGuid } from '~/crypto';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { api, type RotateVaultInput, type ThunkResult, type VaultResponse } from '~/store';

export const MAX_CONFIRM_READS = 3;

function isSaved(vault: VaultResponse, request: RotateVaultInput, keyHash: string): boolean {
  const { wrapType, encryptedVaultKey } = vault.membership;
  if (vault.currentKeyVersion !== request.newKeyVersion) return false;
  if (wrapType !== 'AccountKey' || !encryptedVaultKey) return false;
  const saved = fromBase64(encryptedVaultKey);
  return (
    keyRing.ownVaultKeyHash(vault.id, request.newKeyVersion, saved) === keyHash &&
    !summarizeVault(vault).problem
  );
}

export const confirmRotation =
  (request: RotateVaultInput, keyHash: string): ThunkResult<Promise<boolean>> =>
  async (dispatch) => {
    for (let reads = 0; reads < MAX_CONFIRM_READS; reads++) {
      try {
        const vaults = await dispatch(
          api.endpoints.vaults.initiate(undefined, { subscribe: false, forceRefetch: true }),
        ).unwrap();
        const vault = vaults.find((v) => normalizeGuid(v.id) === normalizeGuid(request.vaultId));
        if (vault && isSaved(vault, request, keyHash)) return true;
      } catch {}
    }
    return false;
  };

import {
  aadOwnVaultKey,
  aadVaultMetadata,
  CryptoError,
  decrypt,
  decryptJson,
  fromBase64,
  type VaultMetadata,
  wipe,
} from '~/crypto';
import { metadataMatches } from '~/hooks/useVaultSummaries';
import type { VaultResponse } from '~/store';

import { personalVaultState } from './personalVault';
import { UnlockError } from './unlockError';

export interface OpenVault {
  vaultId: string;
  keyVersion: number;
  key: Uint8Array;
}

export function openOwnVaults(
  vaults: VaultResponse[],
  userId: string,
  accountKey: Uint8Array,
  kept: Uint8Array[],
): OpenVault[] {
  const opened: OpenVault[] = [];

  for (const vault of vaults) {
    const { membership } = vault;
    if (membership.status !== 'Active' || !membership.encryptedVaultKey) continue;
    if (membership.wrapType !== 'AccountKey') {
      if (vault.type === 'Personal') throw new UnlockError('integrity');
      continue;
    }

    let key: Uint8Array | undefined;
    try {
      key = decrypt(
        accountKey,
        fromBase64(membership.encryptedVaultKey),
        aadOwnVaultKey(vault.id, membership.keyVersion, userId),
      );
      if (membership.keyVersion !== vault.currentKeyVersion) throw new CryptoError('Outdated key.');

      const metadata = decryptJson<VaultMetadata>(
        key,
        fromBase64(vault.encryptedMetadata),
        aadVaultMetadata(vault.id, vault.currentKeyVersion),
      );
      if (!metadataMatches(vault, metadata)) throw new CryptoError('Metadata mismatch.');
    } catch {
      if (key) wipe(key);
      if (vault.type === 'Personal') throw new UnlockError('integrity');
      continue;
    }

    kept.push(key);
    opened.push({ vaultId: vault.id, keyVersion: membership.keyVersion, key });
  }

  const state = personalVaultState(
    vaults,
    userId,
    opened.map((v) => v.vaultId),
  );
  if (state !== 'ok') {
    throw new UnlockError(state === 'missing' ? 'personalVaultMissing' : 'integrity');
  }
  return opened;
}

import { initSodium } from '~/crypto';
import { buildRegistration, discardSecrets } from '~/features/Registration';
import type { AccountKeysResponse, VaultResponse } from '~/store';

import { setMockServerAccount } from './handlers/account';

export interface ServerAccount {
  email: string;
  loginPassword: string;
  masterPassword: string;
  userId: string;
  vaultId: string;
  authKey: string;
  keys: AccountKeysResponse;
  vaults: VaultResponse[];
}

export const TEST_MASTER_PASSWORD = 'harbor-maple-quartz-seventy';
export const TEST_LOGIN_PASSWORD = 'a long and unique login passphrase';

export async function createServerAccount({
  email = 'ana@example.com',
  loginPassword = TEST_LOGIN_PASSWORD,
  masterPassword = TEST_MASTER_PASSWORD,
} = {}): Promise<ServerAccount> {
  await initSodium();
  const { request, secrets } = await buildRegistration({ email, loginPassword, masterPassword });
  discardSecrets(secrets);

  const { keyBundle: bundle } = request;
  const keys: AccountKeysResponse = {
    userId: bundle.userId,
    kdfAlgorithm: 'Argon2id',
    kdfSalt: bundle.kdfSalt,
    kdfMemoryKiB: bundle.kdfMemoryKiB,
    kdfIterations: bundle.kdfIterations,
    encryptedAccountKey: bundle.encryptedAccountKey,
    accountKeyVersion: 1,
    accountKeyCreatedAt: '2026-01-01T00:00:00Z',
    masterPasswordVersion: 1,
    publicEncryptionKey: bundle.publicEncryptionKey,
    publicSigningKey: bundle.publicSigningKey,
    publicKeySignature: bundle.publicKeySignature,
    encryptedPrivateEncryptionKey: bundle.encryptedPrivateEncryptionKey,
    encryptedPrivateSigningKey: bundle.encryptedPrivateSigningKey,
    encryptedContacts: bundle.encryptedContacts,
    rowVersion: 'AAAAAAAAB9E=',
  };
  const vaults: VaultResponse[] = [
    {
      id: bundle.personalVault.id,
      type: 'Personal',
      ownerUserId: bundle.userId,
      ownerFamilyId: null,
      encryptedMetadata: bundle.personalVault.encryptedMetadata,
      encryptedRoster: bundle.personalVault.encryptedRoster,
      rosterVersion: 1,
      currentKeyVersion: 1,
      rotationPending: false,
      memberCount: 1,
      rowVersion: 'AAAAAAAAB9I=',
      membership: {
        permission: 'Manage',
        status: 'Active',
        keyVersion: 1,
        wrapType: 'AccountKey',
        encryptedVaultKey: bundle.personalVault.encryptedVaultKey,
        invitedByUserId: bundle.userId,
        grantedByUserId: null,
        grantSignature: null,
        expiresAt: null,
      },
    },
  ];

  return {
    email,
    loginPassword,
    masterPassword,
    userId: bundle.userId,
    vaultId: bundle.personalVault.id,
    authKey: request.authKey,
    keys,
    vaults,
  };
}

export const serveAccount = (account: ServerAccount) =>
  setMockServerAccount({ keys: account.keys, vaults: account.vaults });

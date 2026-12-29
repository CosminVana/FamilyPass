import {
  aadVaultMetadata,
  aadVaultRoster,
  encryptJson,
  fingerprint,
  grantSignatureMessage,
  keyRing,
  type RosterHistory,
  sealVaultKey,
  selfSignatureMessage,
  sign,
  signingKeyPairFromSeed,
  signRoster,
  toBase64,
  type VaultRoster,
} from '~/crypto';
import type { UserPublicKeysResponse, VaultResponse } from '~/store';

import { fixedBytes, rosterSignerOf, type TestAccount } from './crypto';

export const fingerprintOf = (account: TestAccount) =>
  fingerprint(account.userId, account.encPublicKey, account.sigPublicKey);

export const publicKeysOf = (account: TestAccount): UserPublicKeysResponse => ({
  userId: account.userId,
  email: 'bob@example.com',
  displayName: 'Bob',
  publicEncryptionKey: toBase64(account.encPublicKey),
  publicSigningKey: toBase64(account.sigPublicKey),
  publicKeySignature: toBase64(
    sign(
      selfSignatureMessage(account.userId, 1, account.encPublicKey, account.sigPublicKey),
      signingKeyPairFromSeed(account.sigSeed).secretKey,
    ),
  ),
  accountKeyVersion: 1,
});

export interface SealedVaultOptions {
  id: string;
  granter: TestAccount;
  type?: VaultResponse['type'];
  keyVersion?: number;
  rosterVersion?: number;
  vaultKey?: Uint8Array;
  roster?: VaultRoster['members'];
  signer?: TestAccount | null;
  rosterSigner?: TestAccount | null;
  history?: RosterHistory;
}

export const sealedRoster = (granter: TestAccount): VaultRoster['members'] => [
  { userId: granter.userId, permission: 'manage', fingerprint: fingerprintOf(granter) },
  {
    userId: keyRing.userId,
    permission: 'edit',
    fingerprint: fingerprint(keyRing.userId, keyRing.encPublicKey, keyRing.sigPublicKey),
  },
];

export function makeSealedVault({
  id,
  granter,
  type = 'Shared',
  keyVersion = 1,
  rosterVersion = 1,
  vaultKey = fixedBytes(`sealed-vk/${id}/${keyVersion}`),
  roster = sealedRoster(granter),
  signer = granter,
  rosterSigner = granter,
  history,
}: SealedVaultOptions): VaultResponse {
  const owner = type === 'Personal' ? keyRing.userId : granter.userId;
  const sealed = sealVaultKey(id, keyVersion, vaultKey, keyRing.encPublicKey);
  const metadata = { name: 'Holidays', colour: '#3366cc', type: type.toLowerCase(), owner };
  const document = rosterSigner
    ? signRoster(
        { vaultId: id, keyVersion, rosterVersion },
        roster,
        [],
        rosterSignerOf(rosterSigner),
        history,
      ).document
    : { members: roster };
  return {
    id,
    type,
    ownerUserId: owner,
    ownerFamilyId: null,
    encryptedMetadata: toBase64(encryptJson(vaultKey, metadata, aadVaultMetadata(id, keyVersion))),
    encryptedRoster: toBase64(
      encryptJson(vaultKey, document, aadVaultRoster(id, keyVersion, rosterVersion)),
    ),
    rosterVersion,
    currentKeyVersion: keyVersion,
    rotationPending: false,
    memberCount: 2,
    rowVersion: 'AAAAAAAAB9Q=',
    membership: {
      permission: 'Edit',
      status: 'Active',
      keyVersion,
      wrapType: 'SealedBox',
      encryptedVaultKey: toBase64(sealed),
      invitedByUserId: granter.userId,
      grantedByUserId: granter.userId,
      grantSignature:
        signer &&
        toBase64(
          sign(
            grantSignatureMessage(id, keyVersion, keyRing.userId, keyRing.encPublicKey, sealed),
            signingKeyPairFromSeed(signer.sigSeed).secretKey,
          ),
        ),
      expiresAt: null,
    },
  };
}

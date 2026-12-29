import sodium from 'libsodium-wrappers-sumo';
import { describe, expect, it, vi } from 'vitest';

import {
  aadAccountKey,
  aadContacts,
  aadOwnVaultKey,
  aadPrivateKey,
  aadVaultMetadata,
  aadVaultRoster,
  checkRoster,
  CryptoError,
  decrypt,
  decryptJson,
  deriveAuthKey,
  encryptionPublicKey,
  fingerprint,
  fromBase64,
  initSodium,
  KDF_DEFAULTS,
  selfSignatureMessage,
  signingKeyPairFromSeed,
  toBase64,
  verify,
  WRAPPED_KEY_LENGTH,
} from '~/crypto';
import { deriveMasterKeyLowCost } from '~/test/crypto';

import {
  buildRegistration,
  discardSecrets,
  PERSONAL_VAULT_COLOUR,
  PERSONAL_VAULT_NAME,
  type VaultMetadata,
  type VaultRoster,
} from '../buildRegistration';

vi.mock('~/crypto/kdf', async (importOriginal) =>
  (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()),
);

await initSodium();

const values = {
  email: 'ana@example.com',
  loginPassword: 'lantern-harbor-7',
  masterPassword: 'Velvet-Comet-Juniper-41',
};

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('buildRegistration', () => {
  it('wraps AK under MK derived from the master password and the new salt', async () => {
    const { request, secrets } = await buildRegistration(values);
    const bundle = request.keyBundle;

    const masterKey = deriveMasterKeyLowCost(values.masterPassword, fromBase64(bundle.kdfSalt));
    const wrapped = fromBase64(bundle.encryptedAccountKey);

    expect(wrapped).toHaveLength(WRAPPED_KEY_LENGTH);
    expect(decrypt(masterKey, wrapped, aadAccountKey(bundle.userId, 1))).toEqual(
      secrets.accountKey,
    );
    expect(() => decrypt(masterKey, wrapped, aadAccountKey(bundle.userId, 2))).toThrow(CryptoError);
  });

  it('uses the built-in KDF defaults and a fresh 16-byte salt', async () => {
    const first = await buildRegistration(values);
    const second = await buildRegistration(values);

    expect(first.request.keyBundle.kdfMemoryKiB).toBe(KDF_DEFAULTS.memoryMiB * 1024);
    expect(first.request.keyBundle.kdfIterations).toBe(KDF_DEFAULTS.iterations);
    expect(fromBase64(first.request.keyBundle.kdfSalt)).toHaveLength(16);
    expect(first.request.keyBundle.kdfSalt).not.toBe(second.request.keyBundle.kdfSalt);
  });

  it('generates new version 4 IDs for the user and the personal vault', async () => {
    const { request, secrets } = await buildRegistration(values);

    expect(request.keyBundle.userId).toMatch(GUID);
    expect(request.keyBundle.personalVault.id).toMatch(GUID);
    expect(secrets.userId).toBe(request.keyBundle.userId);
    expect(secrets.vaultId).toBe(request.keyBundle.personalVault.id);
  });

  it('wraps both private keys under AK with their AADs, and the public keys match', async () => {
    const { request, secrets } = await buildRegistration(values);
    const { userId, ...bundle } = request.keyBundle;

    const encPrivate = decrypt(
      secrets.accountKey,
      fromBase64(bundle.encryptedPrivateEncryptionKey),
      aadPrivateKey(userId, 'enc', 1),
    );
    const sigSeed = decrypt(
      secrets.accountKey,
      fromBase64(bundle.encryptedPrivateSigningKey),
      aadPrivateKey(userId, 'sig', 1),
    );

    expect(encPrivate).toEqual(secrets.encPrivateKey);
    expect(sigSeed).toEqual(secrets.sigSeed);
    expect(sigSeed).toHaveLength(32);
    expect(toBase64(encryptionPublicKey(encPrivate))).toBe(bundle.publicEncryptionKey);
    expect(toBase64(signingKeyPairFromSeed(sigSeed).publicKey)).toBe(bundle.publicSigningKey);
  });

  it('creates an empty contacts document under AK', async () => {
    const { request, secrets } = await buildRegistration(values);
    const { userId, encryptedContacts } = request.keyBundle;

    expect(
      decryptJson(secrets.accountKey, fromBase64(encryptedContacts), aadContacts(userId, 1)),
    ).toEqual({ version: 1, contacts: {} });
  });

  it('self-signs the public keys', async () => {
    const { request } = await buildRegistration(values);
    const bundle = request.keyBundle;
    const encPub = fromBase64(bundle.publicEncryptionKey);
    const sigPub = fromBase64(bundle.publicSigningKey);

    const message = selfSignatureMessage(bundle.userId, 1, encPub, sigPub);

    expect(verify(fromBase64(bundle.publicKeySignature), message, sigPub)).toBe(true);
  });

  it('builds the personal vault: own VK copy, metadata and roster with the expected AADs', async () => {
    const { request, secrets } = await buildRegistration(values);
    const { userId, personalVault } = request.keyBundle;
    const vaultId = personalVault.id;

    const vaultKey = decrypt(
      secrets.accountKey,
      fromBase64(personalVault.encryptedVaultKey),
      aadOwnVaultKey(vaultId, 1, userId),
    );
    const metadata = decryptJson<VaultMetadata>(
      vaultKey,
      fromBase64(personalVault.encryptedMetadata),
      aadVaultMetadata(vaultId, 1),
    );
    const roster = decryptJson<VaultRoster>(
      vaultKey,
      fromBase64(personalVault.encryptedRoster),
      aadVaultRoster(vaultId, 1, 1),
    );

    expect(vaultKey).toEqual(secrets.vaultKey);
    expect(metadata).toEqual({
      name: PERSONAL_VAULT_NAME,
      colour: PERSONAL_VAULT_COLOUR,
      type: 'personal',
      owner: userId,
    });
    expect(roster).toMatchObject({
      members: [
        {
          userId,
          permission: 'manage',
          fingerprint: fingerprint(
            userId,
            fromBase64(request.keyBundle.publicEncryptionKey),
            fromBase64(request.keyBundle.publicSigningKey),
          ),
        },
      ],
      proof: { by: userId, previous: null, steps: [] },
    });
    expect(checkRoster({ vaultId, keyVersion: 1, rosterVersion: 1 }, roster).status).toBe('signed');
    expect((fromBase64(personalVault.encryptedMetadata).length - 41) % 256).toBe(0);
    expect((fromBase64(personalVault.encryptedRoster).length - 41) % 256).toBe(0);
  });

  it('sends AuthK derived from AK, and never the master password, MK or AK', async () => {
    const { request, secrets } = await buildRegistration(values);
    const body = JSON.stringify(request);
    const masterKey = deriveMasterKeyLowCost(
      values.masterPassword,
      fromBase64(request.keyBundle.kdfSalt),
    );

    expect(request.authKey).toBe(toBase64(deriveAuthKey(secrets.accountKey)));
    expect(request.email).toBe(values.email);
    expect(request.loginPassword).toBe(values.loginPassword);
    expect(body).not.toContain(values.masterPassword);
    expect(body).not.toContain(toBase64(masterKey));
    expect(body).not.toContain(toBase64(secrets.accountKey));
    expect(body).not.toContain(sodium.to_hex(secrets.accountKey));
    expect(body).not.toContain(toBase64(secrets.vaultKey));
    expect(body).not.toContain(toBase64(secrets.encPrivateKey));
    expect(body).not.toContain(toBase64(secrets.sigSeed));
  });

  it('discardSecrets wipes every key', async () => {
    const { secrets } = await buildRegistration(values);

    discardSecrets(secrets);

    for (const key of [
      secrets.accountKey,
      secrets.encPrivateKey,
      secrets.sigSeed,
      secrets.vaultKey,
    ])
      expect(key.every((byte) => byte === 0)).toBe(true);
  });
});

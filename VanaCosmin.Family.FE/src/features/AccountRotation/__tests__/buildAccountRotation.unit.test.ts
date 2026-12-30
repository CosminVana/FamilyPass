import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  aadAccountKey,
  aadContacts,
  aadOwnVaultKey,
  aadPrivateKey,
  aadVaultRoster,
  decrypt,
  decryptJson,
  deriveAuthKey,
  encryptionPublicKey,
  encryptJson,
  fingerprint,
  fromBase64,
  grantSignatureMessage,
  KDF_DEFAULTS,
  type KdfParams,
  keyRing,
  toBase64,
  toHex,
  vaultKeyHash,
  type VaultRoster,
  verify,
  verifySelfSignature,
} from '~/crypto';
import type { RotationRecipient } from '~/features/VaultRotation';
import type { AccountKeysResponse, VaultRotationSnapshotResponse } from '~/store/api';
import {
  deriveMasterKeyLowCost,
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import { AccountRotationStop, buildAccountRotation } from '../buildAccountRotation';
import { planAccountRotation } from '../plan';

const NEW_PASSWORD = 'lantern-orbit-velvet-ninety';
const MANAGED = '00112233-4455-6677-8899-aabbccddeeff';
const VIEWED = '99999999-8888-4777-8666-555555555555';
const FOLDER = 'dddddddd-0000-4000-8000-000000000004';
const FINGERPRINT = '50391 17264 88015 42937 06158 73420 29846 61573';
const derived: KdfParams[] = [];
const lowCost = (password: string, salt: Uint8Array, params: KdfParams) => {
  derived.push(params);
  return Promise.resolve(deriveMasterKeyLowCost(password, salt));
};

const alice = () => makeTestAccount();
const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const bobFingerprint = () => fingerprint(bob().userId, bob().encPublicKey, bob().sigPublicKey);
const aliceFingerprint = () =>
  fingerprint(TEST_USER_ID, alice().encPublicKey, alice().sigPublicKey);
const contactsDocument = {
  version: 7,
  contacts: {
    [TEST_OTHER_USER_ID]: { fingerprint: FINGERPRINT, trust: 'tofu', pinnedAt: 'now' },
  },
};

const member = (userId: string) => ({
  userId,
  email: `${userId.slice(0, 4)}@example.com`,
  displayName: null,
  permission: 'Edit' as const,
  status: 'Active' as const,
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

function setup() {
  const roster: VaultRoster['members'] = [
    { userId: TEST_USER_ID, permission: 'manage', fingerprint: aliceFingerprint() },
    { userId: TEST_OTHER_USER_ID, permission: 'edit', fingerprint: bobFingerprint() },
  ];
  const managed = makeTestVault({ id: MANAGED, roster, rosterVersion: 3 });
  const viewed = makeTestVault({ id: VIEWED, permission: 'View', keyVersion: 4 });
  const snapshot: VaultRotationSnapshotResponse = {
    currentKeyVersion: 1,
    rosterVersion: 3,
    encryptedMetadata: managed.vault.encryptedMetadata,
    encryptedRoster: managed.vault.encryptedRoster,
    members: [member(TEST_USER_ID), member(TEST_OTHER_USER_ID)],
    items: [],
    folders: [],
  };
  const recipients = new Map<string, RotationRecipient>([
    [
      TEST_OTHER_USER_ID,
      {
        userId: TEST_OTHER_USER_ID,
        name: 'Bob',
        email: 'bob@example.com',
        encPublicKey: bob().encPublicKey,
        fingerprint: bobFingerprint(),
        state: 'match',
      },
    ],
  ]);
  const keys = {
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    masterPasswordVersion: 1,
    encryptedContacts: toBase64(
      encryptJson(alice().accountKey, contactsDocument, aadContacts(TEST_USER_ID, 1)),
    ),
  } as AccountKeysResponse;
  const plan = planAccountRotation([managed.vault, viewed.vault]);
  return { keys, plan, snapshot, recipients, viewedKey: viewed.vaultKey };
}

async function build() {
  const { keys, plan, snapshot, recipients, viewedKey } = setup();
  const built = await buildAccountRotation(
    {
      newMasterPassword: NEW_PASSWORD,
      keys,
      plan,
      managed: [{ vaultId: MANAGED, snapshot, recipients }],
      expectedContacts: 7,
    },
    lowCost,
  );
  const { request } = built;
  const accountKey = decrypt(
    deriveMasterKeyLowCost(NEW_PASSWORD, fromBase64(request.newSalt)),
    fromBase64(request.encryptedAccountKey),
    aadAccountKey(TEST_USER_ID, 2),
  );
  return { built, request, accountKey, viewedKey };
}

beforeEach(async () => {
  derived.length = 0;
  await unlockTestKeyRing();
});
afterEach(() => keyRing.lock());

describe('buildAccountRotation', () => {
  it('wraps a new account key under the new master password with the built-in defaults', async () => {
    const { request, accountKey } = await build();

    expect(derived).toEqual([KDF_DEFAULTS]);
    expect(request.kdfMemoryKiB).toBe(KDF_DEFAULTS.memoryMiB * 1024);
    expect(request.expectedAccountKeyVersion).toBe(1);
    expect(toHex(accountKey)).not.toBe(toHex(alice().accountKey));
    expect(request.newAuthKey).toBe(toBase64(deriveAuthKey(accountKey)));
    expect(() =>
      decrypt(
        deriveMasterKeyLowCost('harbor-maple-quartz-seventy', fromBase64(request.newSalt)),
        fromBase64(request.encryptedAccountKey),
        aadAccountKey(TEST_USER_ID, 2),
      ),
    ).toThrow();
  });

  it('creates new key pairs under the new key with a self-signature for the next version', async () => {
    const { request, accountKey, built } = await build();
    const encPublicKey = fromBase64(request.publicEncryptionKey);
    const sigPublicKey = fromBase64(request.publicSigningKey);

    const encPrivate = decrypt(
      accountKey,
      fromBase64(request.encryptedPrivateEncryptionKey),
      aadPrivateKey(TEST_USER_ID, 'enc', 2),
    );
    expect(encryptionPublicKey(encPrivate)).toEqual(encPublicKey);
    expect(toHex(encPublicKey)).not.toBe(toHex(alice().encPublicKey));
    expect(
      verifySelfSignature(
        TEST_USER_ID,
        2,
        encPublicKey,
        sigPublicKey,
        fromBase64(request.publicKeySignature),
      ),
    ).toBe(true);
    expect(built.fingerprint).toBe(fingerprint(TEST_USER_ID, encPublicKey, sigPublicKey));
    expect(built.fingerprint).not.toBe(aliceFingerprint());
  });

  it('re-wraps vaults it does not manage under the new key only, and flags them', async () => {
    const { request, accountKey, viewedKey } = await build();

    expect(request.rotationPendingVaultIds).toEqual([VIEWED]);
    expect(request.ownVaultKeys).toHaveLength(1);
    const own = request.ownVaultKeys[0];
    expect(own).toMatchObject({ vaultId: VIEWED, keyVersion: 4 });
    const blob = fromBase64(own.encryptedVaultKey);
    expect(decrypt(accountKey, blob, aadOwnVaultKey(VIEWED, 4, TEST_USER_ID))).toEqual(viewedKey);
    expect(() =>
      decrypt(alice().accountKey, blob, aadOwnVaultKey(VIEWED, 4, TEST_USER_ID)),
    ).toThrow();
  });

  it('rotates managed vaults with the new keys and the new fingerprint in the roster', async () => {
    const { request, accountKey, built } = await build();

    expect(request.vaultRotations.map((r) => r.vaultId)).toEqual([MANAGED]);
    const rotation = request.vaultRotations[0].rotation;
    expect(rotation).toMatchObject({ expectedKeyVersion: 1, newKeyVersion: 2, rosterVersion: 4 });
    const self = rotation.members.find((m) => m.userId === TEST_USER_ID)!;
    const blob = fromBase64(self.encryptedVaultKey);
    const vaultKey = decrypt(accountKey, blob, aadOwnVaultKey(MANAGED, 2, TEST_USER_ID));
    expect(() =>
      decrypt(alice().accountKey, blob, aadOwnVaultKey(MANAGED, 2, TEST_USER_ID)),
    ).toThrow();

    const roster = decryptJson<VaultRoster>(
      vaultKey,
      fromBase64(rotation.encryptedRoster),
      aadVaultRoster(MANAGED, 2, 4),
    );
    expect(roster.members.find((m) => m.userId === TEST_USER_ID)?.fingerprint).toBe(
      built.fingerprint,
    );
    expect(roster.members.find((m) => m.userId === TEST_OTHER_USER_ID)?.fingerprint).toBe(
      bobFingerprint(),
    );

    const grant = rotation.members.find((m) => m.userId === TEST_OTHER_USER_ID)!;
    const message = grantSignatureMessage(
      MANAGED,
      2,
      TEST_OTHER_USER_ID,
      bob().encPublicKey,
      fromBase64(grant.encryptedVaultKey),
    );
    const signature = fromBase64(grant.grantSignature!);
    expect(verify(signature, message, fromBase64(request.publicSigningKey))).toBe(true);
    expect(verify(signature, message, alice().sigPublicKey)).toBe(false);
  });

  it('re-encrypts the pinned contacts under the new key', async () => {
    const { built, request, accountKey } = await build();

    expect(
      decryptJson(accountKey, fromBase64(request.encryptedContacts), aadContacts(TEST_USER_ID, 2)),
    ).toEqual({ ...contactsDocument, version: 8 });
    expect(built.contactsVersion).toBe(8);
  });

  it.each([
    ['missing', null, 7],
    ['outdated', undefined, 8],
  ])('stops when the contacts are %s', async (reason, blob, expectedContacts) => {
    const { keys, plan } = setup();
    const encryptedContacts = blob === undefined ? keys.encryptedContacts : blob;

    await expect(
      buildAccountRotation(
        {
          newMasterPassword: NEW_PASSWORD,
          keys: { ...keys, encryptedContacts },
          plan,
          managed: [],
          expectedContacts,
        },
        lowCost,
      ),
    ).rejects.toMatchObject({ name: 'ContactsError', reason });
    expect(derived).toEqual([]);
  });

  it('moves the records of the vaults it rotates to their new keys, and keeps the others', async () => {
    const { keys, plan, snapshot, recipients } = setup();
    const record = (keyVersion: number) => ({
      keyVersion,
      rosterVersion: 1,
      keyHash: 'ab'.repeat(32),
      managers: { [TEST_OTHER_USER_ID]: FINGERPRINT },
      rosterHash: 'cd'.repeat(32),
    });
    const document = {
      ...contactsDocument,
      vaults: { [MANAGED]: record(1), [VIEWED]: record(4) },
    };

    const built = await buildAccountRotation(
      {
        newMasterPassword: NEW_PASSWORD,
        keys: {
          ...keys,
          encryptedContacts: toBase64(
            encryptJson(alice().accountKey, document, aadContacts(TEST_USER_ID, 1)),
          ),
        },
        plan,
        managed: [{ vaultId: MANAGED, snapshot, recipients }],
        expectedContacts: 7,
      },
      lowCost,
    );

    const accountKey = decrypt(
      deriveMasterKeyLowCost(NEW_PASSWORD, fromBase64(built.request.newSalt)),
      fromBase64(built.request.encryptedAccountKey),
      aadAccountKey(TEST_USER_ID, 2),
    );
    const self = built.request.vaultRotations[0].rotation.members.find(
      (m) => m.userId === TEST_USER_ID,
    )!;
    const vaultKey = decrypt(
      accountKey,
      fromBase64(self.encryptedVaultKey),
      aadOwnVaultKey(MANAGED, 2, TEST_USER_ID),
    );
    expect(
      decryptJson(
        accountKey,
        fromBase64(built.request.encryptedContacts),
        aadContacts(TEST_USER_ID, 2),
      ),
    ).toEqual({
      ...contactsDocument,
      version: 8,
      vaults: {
        [MANAGED]: {
          keyVersion: 2,
          rosterVersion: 4,
          keyHash: vaultKeyHash(MANAGED, 2, vaultKey),
          managers: { [TEST_USER_ID]: built.fingerprint },
          rosterHash: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
        },
        [VIEWED]: record(4),
      },
    });
  });

  it('stops when a managed vault has something that does not open', async () => {
    const { keys, plan, snapshot, recipients } = setup();
    const damaged = { id: FOLDER, encryptedName: btoa('x'.repeat(80)), keyVersion: 1 };

    await expect(
      buildAccountRotation(
        {
          newMasterPassword: NEW_PASSWORD,
          keys,
          plan,
          managed: [
            { vaultId: MANAGED, snapshot: { ...snapshot, folders: [damaged] }, recipients },
          ],
          expectedContacts: 7,
        },
        lowCost,
      ),
    ).rejects.toMatchObject({
      reason: 'damaged',
      damage: { vaultId: MANAGED, folderIds: [FOLDER] },
    });
  });

  it('stops when the keys changed on another device', async () => {
    const { keys, plan } = setup();

    await expect(
      buildAccountRotation(
        {
          newMasterPassword: NEW_PASSWORD,
          keys: { ...keys, accountKeyVersion: 2 },
          plan,
          managed: [],
          expectedContacts: 7,
        },
        lowCost,
      ),
    ).rejects.toEqual(new AccountRotationStop('keysChanged'));
  });

  it('stops when a vault it only re-wraps is not open on this device', async () => {
    const { keys, plan } = setup();
    keyRing.forgetKeysBefore(VIEWED, 5);

    await expect(
      buildAccountRotation(
        { newMasterPassword: NEW_PASSWORD, keys, plan, managed: [], expectedContacts: 7 },
        lowCost,
      ),
    ).rejects.toMatchObject({ reason: 'vaultUnavailable' });
    expect(derived).toEqual([]);
  });
});

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  aadVaultMetadata,
  encryptJson,
  fromBase64,
  generateVaultKey,
  keyRing,
  sealVaultKey,
  toBase64,
} from '~/crypto';
import { deriveMasterKey } from '~/crypto/kdf';
import type { AccountKeysResponse, VaultResponse } from '~/store';
import { createServerAccount, type ServerAccount } from '~/test/account';

import { prepareUnlock, UnlockError, type UnlockFailure } from '../prepareUnlock';

vi.mock('~/crypto/kdf', async (importOriginal) => {
  const mocked = (await import('~/test/lowCostKdf')).mockKdfModule(
    await importOriginal<typeof import('~/crypto/kdf')>(),
  );
  return { ...mocked, deriveMasterKey: vi.fn(mocked.deriveMasterKey) };
});

const OTHER_USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const SHARED_VAULT = '99999999-8888-4777-8666-555555555555';

let account: ServerAccount;
let other: ServerAccount;

beforeAll(async () => {
  account = await createServerAccount();
  other = await createServerAccount({ email: 'bob@example.com' });
});

afterEach(() => {
  keyRing.lock();
  vi.mocked(deriveMasterKey).mockClear();
});

const failureOf = async (
  keys: AccountKeysResponse,
  vaults: VaultResponse[],
  password = account.masterPassword,
): Promise<UnlockFailure> => {
  const error = await prepareUnlock(password, keys, vaults).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UnlockError);
  return (error as UnlockError).reason;
};

const sealedSharedVault = (overrides: Partial<VaultResponse> = {}): VaultResponse => {
  const key = generateVaultKey();
  const sealed = sealVaultKey(SHARED_VAULT, 1, key, fromBase64(account.keys.publicEncryptionKey));
  const metadata = { name: 'Holidays', colour: '#3366cc', type: 'shared', owner: OTHER_USER };
  return {
    id: SHARED_VAULT,
    type: 'Shared',
    ownerUserId: OTHER_USER,
    ownerFamilyId: null,
    encryptedMetadata: toBase64(encryptJson(key, metadata, aadVaultMetadata(SHARED_VAULT, 1))),
    encryptedRoster: account.vaults[0].encryptedRoster,
    rosterVersion: 1,
    currentKeyVersion: 1,
    rotationPending: false,
    memberCount: 2,
    rowVersion: 'AAAAAAAAB9Q=',
    membership: {
      permission: 'View',
      status: 'Active',
      keyVersion: 1,
      wrapType: 'SealedBox',
      encryptedVaultKey: toBase64(sealed),
      invitedByUserId: OTHER_USER,
      grantedByUserId: OTHER_USER,
      grantSignature: null,
      expiresAt: null,
    },
    ...overrides,
  };
};

describe('prepareUnlock', () => {
  it('derives, verifies and returns an unlock that stays closed until it is committed', async () => {
    const unlock = await prepareUnlock(account.masterPassword, account.keys, account.vaults);

    expect(unlock.userId).toBe(account.userId);
    expect(keyRing.isUnlocked()).toBe(false);

    unlock.commit();

    expect(keyRing.isUnlocked()).toBe(true);
    expect(keyRing.userId).toBe(account.userId);
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
    expect(toBase64(keyRing.authKey())).toBe(account.authKey);
  });

  it('opens the account with the stored KDF parameters, never with built-in ones', async () => {
    await prepareUnlock(account.masterPassword, account.keys, account.vaults);

    expect(deriveMasterKey).toHaveBeenCalledWith(
      account.masterPassword,
      fromBase64(account.keys.kdfSalt),
      { memoryMiB: account.keys.kdfMemoryKiB / 1024, iterations: account.keys.kdfIterations },
    );
  });

  it('reports a wrong master password and leaves the key ring locked', async () => {
    expect(await failureOf(account.keys, account.vaults, 'not the master password')).toBe(
      'wrongPassword',
    );
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('discarding wipes the keys without opening the vault', async () => {
    const unlock = await prepareUnlock(account.masterPassword, account.keys, account.vaults);

    unlock.discard();

    expect(keyRing.isUnlocked()).toBe(false);
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(false);
  });

  it('leaves a vault key that someone else sealed to the user closed (checks it after the unlock)', async () => {
    const shared = sealedSharedVault();

    (
      await prepareUnlock(account.masterPassword, account.keys, [...account.vaults, shared])
    ).commit();

    expect(keyRing.hasVaultKey(SHARED_VAULT, 1)).toBe(false);
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
  });

  it('skips vaults that are not active, and shared vaults that do not verify', async () => {
    const broken = sealedSharedVault({ id: '11111111-1111-4111-8111-111111111111' });
    const pending = sealedSharedVault({
      membership: {
        ...sealedSharedVault().membership,
        status: 'PendingKey',
        encryptedVaultKey: null,
      },
    });
    const tampered = sealedSharedVault({
      type: 'Family',
      ownerFamilyId: OTHER_USER,
      ownerUserId: null,
    });

    (
      await prepareUnlock(account.masterPassword, account.keys, [
        ...account.vaults,
        broken,
        pending,
        tampered,
      ])
    ).commit();

    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
    expect(keyRing.hasVaultKey(broken.id, 1)).toBe(false);
    expect(keyRing.hasVaultKey(SHARED_VAULT, 1)).toBe(false);
  });

  describe('refuses KDF parameters outside the built-in range, before deriving anything', () => {
    it.each([
      ['memory below 19 MiB', { kdfMemoryKiB: 1024 }],
      ['memory above 512 MiB', { kdfMemoryKiB: 513 * 1024 }],
      ['memory that is not whole MiB', { kdfMemoryKiB: 64 * 1024 + 1 }],
      ['one iteration', { kdfIterations: 1 }],
      ['eleven iterations', { kdfIterations: 11 }],
      ['an unknown algorithm', { kdfAlgorithm: 'Scrypt' as 'Argon2id' }],
    ])('%s', async (_, change) => {
      expect(await failureOf({ ...account.keys, ...change }, account.vaults)).toBe('kdfOutOfRange');

      expect(deriveMasterKey).not.toHaveBeenCalled();
      expect(keyRing.isUnlocked()).toBe(false);
    });
  });

  describe('refuses data that does not hold together', () => {
    it('public keys that do not belong to the private keys', async () => {
      const keys = { ...account.keys, publicEncryptionKey: other.keys.publicEncryptionKey };

      expect(await failureOf(keys, account.vaults)).toBe('integrity');
    });

    it('a self-signature that does not verify', async () => {
      const keys = { ...account.keys, publicKeySignature: other.keys.publicKeySignature };

      expect(await failureOf(keys, account.vaults)).toBe('integrity');
    });

    it('a salt of the wrong length', async () => {
      const keys = { ...account.keys, kdfSalt: toBase64(new Uint8Array(8)) };

      expect(await failureOf(keys, account.vaults)).toBe('integrity');
    });

    it('private keys moved from another account', async () => {
      const keys = {
        ...account.keys,
        encryptedPrivateEncryptionKey: other.keys.encryptedPrivateEncryptionKey,
      };

      expect(await failureOf(keys, account.vaults)).toBe('integrity');
    });

    it('a missing personal vault, as its own reason (offers to finish an account deletion)', async () => {
      expect(await failureOf(account.keys, [])).toBe('personalVaultMissing');
      expect(await failureOf(account.keys, [sealedSharedVault()])).toBe('personalVaultMissing');
    });

    it('a personal vault presented as another type', async () => {
      const vaults = [{ ...account.vaults[0], type: 'Shared' as const }];

      expect(await failureOf(account.keys, vaults)).toBe('personalVaultMissing');
    });

    it('a personal vault owned by someone else', async () => {
      const vaults = [{ ...account.vaults[0], ownerUserId: OTHER_USER }];

      expect(await failureOf(account.keys, vaults)).toBe('integrity');
    });

    it('a personal vault whose key is not the current version', async () => {
      const vaults = [{ ...account.vaults[0], currentKeyVersion: 2 }];

      expect(await failureOf(account.keys, vaults)).toBe('integrity');
    });

    it('a personal vault whose key was copied from another vault', async () => {
      const vaults = [
        {
          ...account.vaults[0],
          membership: {
            ...account.vaults[0].membership,
            encryptedVaultKey: other.vaults[0].membership.encryptedVaultKey,
          },
        },
      ];

      expect(await failureOf(account.keys, vaults)).toBe('integrity');
    });
  });
});

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  fixedBytes,
  makeTestAccount,
  TEST_ITEM_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
} from '~/test/crypto';

import { aadOwnVaultKey, aadPrivateKey } from '../aad';
import { decrypt } from '../aead';
import { CryptoError } from '../errors';
import { type CandidateVaultKey, keyRing } from '../keyRing';
import { deriveAuthKey, generateItemKey, generateVaultKey, vaultKeyHash } from '../keys';
import { encryptJson } from '../padding';
import { sealVaultKey } from '../seal';
import { verify } from '../signing';
import { initSodium } from '../sodium';

beforeAll(async () => {
  await initSodium();
});

beforeEach(() => keyRing.lock());

describe('keyRing', () => {
  it('is locked by default and refuses operations', () => {
    expect(keyRing.isUnlocked()).toBe(false);
    expect(() => keyRing.authKey()).toThrow(/locked/);
    expect(() => keyRing.addVaultKey(TEST_VAULT_ID, 1, generateVaultKey())).toThrow(/locked/);
  });

  it('exposes public values and the auth key after unlock', () => {
    const alice = makeTestAccount();
    keyRing.unlock({ ...alice });
    expect(keyRing.isUnlocked()).toBe(true);
    expect(keyRing.userId).toBe(TEST_USER_ID);
    expect(keyRing.accountKeyVersion).toBe(1);
    expect(keyRing.encPublicKey).toEqual(alice.encPublicKey);
    expect(keyRing.sigPublicKey).toEqual(alice.sigPublicKey);
    expect(keyRing.authKey()).toEqual(deriveAuthKey(makeTestAccount().accountKey));
  });

  it('wraps private keys under AK with the 5.3 AAD, and signs', () => {
    const alice = makeTestAccount();
    keyRing.unlock({ ...alice });
    const wrapped = keyRing.wrapPrivateKey('enc');
    expect(wrapped.length).toBe(73);
    expect(decrypt(alice.accountKey, wrapped, aadPrivateKey(TEST_USER_ID, 'enc', 1))).toEqual(
      makeTestAccount().encPrivateKey,
    );
    expect(keyRing.wrapPrivateKey('sig').length).toBe(73);
    const signature = keyRing.sign('hello');
    expect(verify(signature, 'hello', alice.sigPublicKey)).toBe(true);
  });

  it('encrypts with AK, vault keys and item keys', () => {
    keyRing.unlock({ ...makeTestAccount() });
    const aad = 'ctx';
    const blob = keyRing.encryptJsonWithAccountKey({ a: 1 }, aad);
    expect(keyRing.decryptJsonWithAccountKey(blob, aad)).toEqual({ a: 1 });
    const raw = keyRing.encryptWithAccountKey(new Uint8Array([1, 2]), aad);
    expect(keyRing.decryptWithAccountKey(raw, aad)).toEqual(new Uint8Array([1, 2]));

    keyRing.addVaultKey(TEST_VAULT_ID, 1, generateVaultKey());
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(true);
    const vb = keyRing.encryptJsonWithVaultKey(TEST_VAULT_ID, 1, { n: 'x' }, aad);
    expect(keyRing.decryptJsonWithVaultKey(TEST_VAULT_ID, 1, vb, aad)).toEqual({ n: 'x' });
    const vr = keyRing.encryptWithVaultKey(TEST_VAULT_ID, 1, new Uint8Array([9]), aad);
    expect(keyRing.decryptWithVaultKey(TEST_VAULT_ID, 1, vr, aad)).toEqual(new Uint8Array([9]));
    expect(() => keyRing.encryptWithVaultKey(TEST_VAULT_ID, 2, new Uint8Array(), aad)).toThrow(
      /not available/,
    );

    keyRing.addItemKey(TEST_VAULT_ID, 1, TEST_ITEM_ID, generateItemKey());
    const item = keyRing.encryptItem(TEST_ITEM_ID, 1, { title: 'Netflix' });
    expect(keyRing.decryptItem(TEST_ITEM_ID, 1, item)).toEqual({ title: 'Netflix' });
    expect(() => keyRing.decryptItem(TEST_ITEM_ID, 2, item)).toThrow(CryptoError);
  });

  it('wraps and reloads own vault keys and item keys', () => {
    keyRing.unlock({ ...makeTestAccount() });
    keyRing.addVaultKey(TEST_VAULT_ID, 1, fixedBytes('vk'));
    const wrapped = keyRing.wrapVaultKeyForSelf(TEST_VAULT_ID, 1);
    expect(wrapped.length).toBe(73);
    expect(
      decrypt(
        makeTestAccount().accountKey,
        wrapped,
        aadOwnVaultKey(TEST_VAULT_ID, 1, TEST_USER_ID),
      ),
    ).toEqual(fixedBytes('vk'));

    keyRing.addItemKey(TEST_VAULT_ID, 1, TEST_ITEM_ID, fixedBytes('ik'));
    const wrappedIk = keyRing.wrapItemKey(TEST_VAULT_ID, 1, TEST_ITEM_ID);
    const payload = keyRing.encryptItem(TEST_ITEM_ID, 1, { t: 1 });
    keyRing.lock();

    keyRing.unlock({ ...makeTestAccount() });
    keyRing.loadOwnVaultKey(TEST_VAULT_ID, 1, wrapped);
    keyRing.loadItemKey(TEST_VAULT_ID, 1, TEST_ITEM_ID, wrappedIk);
    expect(keyRing.decryptItem(TEST_ITEM_ID, 1, payload)).toEqual({ t: 1 });
    expect(() => keyRing.loadOwnVaultKey(TEST_VAULT_ID, 2, wrapped)).toThrow(CryptoError);
  });

  it('opens a vault key sealed by someone else', () => {
    const alice = makeTestAccount();
    keyRing.unlock({ ...alice });
    const sealed = sealVaultKey(TEST_VAULT_ID, 2, fixedBytes('vk2'), alice.encPublicKey);
    const check = vi.fn(() => true);
    expect(keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 2, sealed, check)).toBe('accepted');
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(true);
    expect(() => keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 3, sealed, check)).toThrow(
      CryptoError,
    );
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('keeps a sealed key only when its check passes, and wipes it otherwise', () => {
    const alice = makeTestAccount();
    keyRing.unlock({ ...alice });
    const sealed = sealVaultKey(TEST_VAULT_ID, 2, fixedBytes('vk2'), alice.encPublicKey);
    const blob = encryptJson(fixedBytes('vk2'), { ok: true }, 'ctx');
    let candidate: CandidateVaultKey | undefined;

    expect(
      keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 2, sealed, (opened) => {
        candidate = opened;
        expect(opened.decryptJson(blob, 'ctx')).toEqual({ ok: true });
        return false;
      }),
    ).toBe('refused');
    expect(() =>
      keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 2, sealed, () => {
        throw new Error('check failed');
      }),
    ).toThrow('check failed');

    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(false);
    expect(() => candidate?.decryptJson(blob, 'ctx')).toThrow(CryptoError);
  });

  it('never replaces a key it holds with a sealed one', () => {
    const alice = makeTestAccount();
    keyRing.unlock({ ...alice });
    keyRing.addVaultKey(TEST_VAULT_ID, 2, fixedBytes('vk2'));
    const hash = keyRing.vaultKeyHash(TEST_VAULT_ID, 2);
    const other = sealVaultKey(TEST_VAULT_ID, 2, fixedBytes('evil'), alice.encPublicKey);
    const same = sealVaultKey(TEST_VAULT_ID, 2, fixedBytes('vk2'), alice.encPublicKey);

    expect(keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 2, other, () => true)).toBe('conflict');
    expect(keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 2, same, () => true)).toBe('accepted');
    expect(keyRing.acceptSealedVaultKey(TEST_VAULT_ID, 2, same, () => false)).toBe('refused');

    expect(keyRing.vaultKeyHash(TEST_VAULT_ID, 2)).toBe(hash);
  });

  it('hashes a vault key with its vault and version', () => {
    keyRing.unlock({ ...makeTestAccount() });
    keyRing.addVaultKey(TEST_VAULT_ID, 1, fixedBytes('vk'));
    keyRing.addVaultKey(TEST_VAULT_ID, 2, fixedBytes('vk'));
    keyRing.addVaultKey(TEST_USER_ID, 1, fixedBytes('vk'));

    const hash = keyRing.vaultKeyHash(TEST_VAULT_ID, 1);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(vaultKeyHash(TEST_VAULT_ID.toUpperCase(), 1, fixedBytes('vk')));
    expect(keyRing.vaultKeyHash(TEST_VAULT_ID, 2)).not.toBe(hash);
    expect(keyRing.vaultKeyHash(TEST_USER_ID, 1)).not.toBe(hash);
  });

  it('forgetKeysBefore() zeroes and drops the earlier vault keys and the item keys under them', () => {
    keyRing.unlock({ ...makeTestAccount() });
    const older = generateVaultKey();
    const olderItemKey = generateItemKey();
    keyRing.addVaultKey(TEST_VAULT_ID, 1, older);
    keyRing.addVaultKey(TEST_VAULT_ID, 2, generateVaultKey());
    keyRing.addVaultKey(TEST_USER_ID, 1, generateVaultKey());
    keyRing.addItemKey(TEST_VAULT_ID, 1, TEST_ITEM_ID, olderItemKey);
    keyRing.addItemKey(TEST_VAULT_ID, 2, TEST_USER_ID, generateItemKey());

    keyRing.forgetKeysBefore(TEST_VAULT_ID.toUpperCase(), 2);

    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(true);
    expect(keyRing.hasVaultKey(TEST_USER_ID, 1)).toBe(true);
    expect([...older, ...olderItemKey].every((byte) => byte === 0)).toBe(true);
    expect(() => keyRing.encryptItem(TEST_ITEM_ID, 1, {})).toThrow(/not available/);
    expect(() => keyRing.encryptItem(TEST_USER_ID, 1, {})).not.toThrow();
  });

  it('forgetVaultKey() drops one version and the item keys under it', () => {
    keyRing.unlock({ ...makeTestAccount() });
    const dropped = generateVaultKey();
    keyRing.addVaultKey(TEST_VAULT_ID, 1, generateVaultKey());
    keyRing.addVaultKey(TEST_VAULT_ID, 2, dropped);
    keyRing.addItemKey(TEST_VAULT_ID, 2, TEST_ITEM_ID, generateItemKey());

    keyRing.forgetVaultKey(TEST_VAULT_ID.toUpperCase(), 2);

    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(true);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(false);
    expect(dropped.every((byte) => byte === 0)).toBe(true);
    expect(() => keyRing.encryptItem(TEST_ITEM_ID, 1, {})).toThrow(/not available/);
  });

  it('ownVaultKeyHash() hashes a wrapped copy without loading it', () => {
    keyRing.unlock({ ...makeTestAccount() });
    keyRing.addVaultKey(TEST_VAULT_ID, 1, generateVaultKey());
    const hash = keyRing.vaultKeyHash(TEST_VAULT_ID, 1);
    const wrapped = keyRing.wrapVaultKeyForSelf(TEST_VAULT_ID, 1);
    keyRing.forgetVaultKey(TEST_VAULT_ID, 1);

    expect(keyRing.ownVaultKeyHash(TEST_VAULT_ID, 1, wrapped)).toBe(hash);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
  });

  it('lock() zeroes every buffer, drops the keys and emits locked', () => {
    const secrets = makeTestAccount();
    const buffers = [secrets.accountKey, secrets.encPrivateKey, secrets.sigSeed];
    const vk = generateVaultKey();
    const ik = generateItemKey();
    keyRing.unlock(secrets);
    keyRing.addVaultKey(TEST_VAULT_ID, 1, vk);
    keyRing.addItemKey(TEST_VAULT_ID, 1, TEST_ITEM_ID, ik);
    const listener = vi.fn();
    const off = keyRing.onLocked(listener);

    keyRing.lock();

    for (const buffer of [...buffers, vk, ik])
      expect(buffer.every((byte) => byte === 0)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(keyRing.isUnlocked()).toBe(false);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
    expect(() => keyRing.encryptItem(TEST_ITEM_ID, 1, {})).toThrow(CryptoError);

    off();
    keyRing.lock();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('unlock() emits unlocked once the secrets are loaded, and not after unsubscribing', () => {
    const listener = vi.fn(() => expect(keyRing.isUnlocked()).toBe(true));
    const off = keyRing.onUnlocked(listener);

    keyRing.unlock(makeTestAccount());
    expect(listener).toHaveBeenCalledTimes(1);

    off();
    keyRing.unlock(makeTestAccount());
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('replacing a vault key zeroes the old buffer', () => {
    keyRing.unlock({ ...makeTestAccount() });
    const first = generateVaultKey();
    keyRing.addVaultKey(TEST_VAULT_ID, 1, first);
    keyRing.addVaultKey(TEST_VAULT_ID, 1, generateVaultKey());
    expect(first.every((b) => b === 0)).toBe(true);
  });
});

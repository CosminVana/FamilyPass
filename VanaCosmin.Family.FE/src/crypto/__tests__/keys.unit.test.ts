import { describe, expect, it } from 'vitest';

import {
  fixedBytes,
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
} from '~/test/crypto';

import { toHex } from '../codec';
import { CryptoError } from '../errors';
import {
  deriveAuthKey,
  encryptionPublicKey,
  generateAccountKey,
  generateEncryptionKeyPair,
  generateItemKey,
  generateSigningKeyPair,
  generateVaultKey,
  signingKeyPairFromSeed,
} from '../keys';
import { bytesToGuid, guidToBytes, openVaultKey, sealVaultKey } from '../seal';
import {
  fingerprint,
  fingerprintMessage,
  grantSignatureMessage,
  selfSignatureMessage,
  sign,
  verify,
  verifySelfSignature,
} from '../signing';
import { initSodium } from '../sodium';

await initSodium();

describe('keys', () => {
  it('generates 32-byte random keys', () => {
    for (const k of [generateAccountKey(), generateVaultKey(), generateItemKey()])
      expect(k.length).toBe(32);
    expect(toHex(generateAccountKey())).not.toBe(toHex(generateAccountKey()));
  });

  it('generates matching X25519 pairs', () => {
    const pair = generateEncryptionKeyPair();
    expect(pair.publicKey.length).toBe(32);
    expect(encryptionPublicKey(pair.privateKey)).toEqual(pair.publicKey);
  });

  it('generates Ed25519 pairs from a seed (seed 32, secret key 64)', () => {
    const pair = generateSigningKeyPair();
    expect(pair.seed.length).toBe(32);
    expect(pair.secretKey.length).toBe(64);
    expect(signingKeyPairFromSeed(pair.seed).publicKey).toEqual(pair.publicKey);
    expect(() => signingKeyPairFromSeed(new Uint8Array(5))).toThrow(CryptoError);
  });

  it('derives a deterministic 32-byte auth key that differs from AK', () => {
    const ak = fixedBytes('ak');
    const auth = deriveAuthKey(ak);
    expect(auth.length).toBe(32);
    expect(auth).toEqual(deriveAuthKey(ak));
    expect(auth).not.toEqual(ak);
    expect(deriveAuthKey(fixedBytes('ak2'))).not.toEqual(auth);
    expect(() => deriveAuthKey(new Uint8Array(3))).toThrow(CryptoError);
  });
});

describe('guid bytes (RFC 4122 order)', () => {
  const guid = '00112233-4455-6677-8899-aabbccddeeff';
  const hex = '00112233445566778899aabbccddeeff';

  it('matches the shared vector', () => {
    expect(toHex(guidToBytes(guid))).toBe(hex);
    expect(bytesToGuid(guidToBytes(guid))).toBe(guid);
  });

  it('rejects invalid input', () => {
    expect(() => guidToBytes('nope')).toThrow(CryptoError);
    expect(() => bytesToGuid(new Uint8Array(3))).toThrow(CryptoError);
  });
});

describe('sealed vault key', () => {
  const alice = makeTestAccount('alice');
  const vk = fixedBytes('vk');

  it('seals to 100 bytes and opens for the right vault and version', () => {
    const sealed = sealVaultKey(TEST_VAULT_ID, 3, vk, alice.encPublicKey);
    expect(sealed.length).toBe(100);
    expect(openVaultKey(sealed, alice.encPublicKey, alice.encPrivateKey, TEST_VAULT_ID, 3)).toEqual(
      vk,
    );
  });

  it('checks vault id and version after opening', () => {
    const sealed = sealVaultKey(TEST_VAULT_ID, 3, vk, alice.encPublicKey);
    expect(() =>
      openVaultKey(sealed, alice.encPublicKey, alice.encPrivateKey, TEST_USER_ID, 3),
    ).toThrow(/another vault/);
    expect(() =>
      openVaultKey(sealed, alice.encPublicKey, alice.encPrivateKey, TEST_VAULT_ID, 4),
    ).toThrow(/version/);
  });

  it('fails for another recipient, a bad length or a tampered box', () => {
    const bob = makeTestAccount('bob', TEST_OTHER_USER_ID);
    const sealed = sealVaultKey(TEST_VAULT_ID, 1, vk, alice.encPublicKey);
    expect(() =>
      openVaultKey(sealed, bob.encPublicKey, bob.encPrivateKey, TEST_VAULT_ID, 1),
    ).toThrow(CryptoError);
    expect(() =>
      openVaultKey(sealed.slice(1), alice.encPublicKey, alice.encPrivateKey, TEST_VAULT_ID, 1),
    ).toThrow(/length/);
    sealed[60] ^= 1;
    expect(() =>
      openVaultKey(sealed, alice.encPublicKey, alice.encPrivateKey, TEST_VAULT_ID, 1),
    ).toThrow(CryptoError);
  });

  it('validates inputs when sealing', () => {
    expect(() => sealVaultKey(TEST_VAULT_ID, 1, new Uint8Array(5), alice.encPublicKey)).toThrow(
      CryptoError,
    );
    expect(() => sealVaultKey(TEST_VAULT_ID, -1, vk, alice.encPublicKey)).toThrow(CryptoError);
  });
});

describe('signing and fingerprints', () => {
  const alice = makeTestAccount('alice');
  const pair = signingKeyPairFromSeed(alice.sigSeed);

  it('builds the documented message strings', () => {
    const enc = new Uint8Array([0xab, 0xcd]);
    const sig = new Uint8Array([0x01, 0x02]);
    expect(selfSignatureMessage(TEST_USER_ID, 2, enc, sig)).toBe(
      `fam/v1/sig/keys/${TEST_USER_ID}/2/abcd/0102`,
    );
    const sealed = new Uint8Array([1, 2, 3]);
    const message = grantSignatureMessage(TEST_VAULT_ID, 5, TEST_OTHER_USER_ID, enc, sealed);
    expect(message).toMatch(
      new RegExp(`^fam/v1/sig/grant/${TEST_VAULT_ID}/5/${TEST_OTHER_USER_ID}/abcd/[0-9a-f]{64}$`),
    );
  });

  it('signs and verifies, and rejects other messages, keys and tampering', () => {
    const message = selfSignatureMessage(TEST_USER_ID, 1, alice.encPublicKey, alice.sigPublicKey);
    const signature = sign(message, pair.secretKey);
    expect(signature.length).toBe(64);
    expect(verify(signature, message, pair.publicKey)).toBe(true);
    expect(verify(signature, message + 'x', pair.publicKey)).toBe(false);
    expect(verify(signature, message, makeTestAccount('bob').sigPublicKey)).toBe(false);
    signature[0] ^= 1;
    expect(verify(signature, message, pair.publicKey)).toBe(false);
    expect(verify(new Uint8Array(3), message, pair.publicKey)).toBe(false);
  });

  it('matches the Ed25519 vector shared with the back-end', () => {
    const shared = signingKeyPairFromSeed(Uint8Array.from({ length: 32 }, (_, i) => i));
    expect(toHex(shared.publicKey)).toBe(
      '03a107bff3ce10be1d70dd18e74bc09967e4d6309ba50d5f1ddc8664125531b8',
    );
    const message = 'fam/v1/sig/keys/00112233-4455-6677-8899-aabbccddeeff/1/aa/bb';
    expect(toHex(sign(message, shared.secretKey))).toBe(
      'dcba2d101b1051d37d824c99f4650f55e3938ad5b3ad301aef04a6c76224f9a68065b11485f311d1b197c1592e36012fbf7dc126b9569404fb84f58be0d15508',
    );
  });

  it('formats fingerprints as 8 groups of 5 digits, deterministically', () => {
    const fp = fingerprint(TEST_USER_ID, alice.encPublicKey, alice.sigPublicKey);
    expect(fp).toMatch(/^(\d{5} ){7}\d{5}$/);
    expect(fingerprint(TEST_USER_ID, alice.encPublicKey, alice.sigPublicKey)).toBe(fp);
    expect(fingerprint(TEST_OTHER_USER_ID, alice.encPublicKey, alice.sigPublicKey)).not.toBe(fp);
    expect(
      fingerprint(TEST_USER_ID, alice.encPublicKey, makeTestAccount('bob').sigPublicKey),
    ).not.toBe(fp);
  });

  it('matches a known vector (BLAKE2b-256, 4-byte big-endian groups mod 100000)', () => {
    const encPub = new Uint8Array(32).fill(0x11);
    const sigPub = new Uint8Array(32).fill(0x22);
    expect(fingerprintMessage(TEST_USER_ID, encPub, sigPub)).toBe(
      `fam/v1/fp/${TEST_USER_ID}/${'11'.repeat(32)}/${'22'.repeat(32)}`,
    );
    expect(fingerprint(TEST_USER_ID.toUpperCase(), encPub, sigPub)).toBe(
      '41783 28907 55771 36385 21346 81545 74429 09980',
    );
  });

  describe('verifySelfSignature', () => {
    const signed = (version = 1) =>
      sign(
        selfSignatureMessage(TEST_USER_ID, version, alice.encPublicKey, alice.sigPublicKey),
        signingKeyPairFromSeed(alice.sigSeed).secretKey,
      );

    it('accepts keys signed by their own signing key', () => {
      expect(
        verifySelfSignature(TEST_USER_ID, 1, alice.encPublicKey, alice.sigPublicKey, signed()),
      ).toBe(true);
    });

    it.each([
      [
        'another user ID',
        () => [TEST_OTHER_USER_ID, 1, alice.encPublicKey, alice.sigPublicKey, signed()],
      ],
      [
        'another key version',
        () => [TEST_USER_ID, 2, alice.encPublicKey, alice.sigPublicKey, signed()],
      ],
      [
        'a substituted encryption key',
        () => [TEST_USER_ID, 1, makeTestAccount('bob').encPublicKey, alice.sigPublicKey, signed()],
      ],
      [
        'a short key',
        () => [TEST_USER_ID, 1, alice.encPublicKey.slice(1), alice.sigPublicKey, signed()],
      ],
      [
        'a short signature',
        () => [TEST_USER_ID, 1, alice.encPublicKey, alice.sigPublicKey, signed().slice(1)],
      ],
      ['a bad user ID', () => ['not-a-guid', 1, alice.encPublicKey, alice.sigPublicKey, signed()]],
    ] as const)('refuses %s without throwing', (_, args) => {
      const [userId, version, enc, sig, signature] = args() as [
        string,
        number,
        Uint8Array,
        Uint8Array,
        Uint8Array,
      ];
      expect(verifySelfSignature(userId, version, enc, sig, signature)).toBe(false);
    });
  });
});

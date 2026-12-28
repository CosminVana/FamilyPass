import { beforeAll, describe, expect, it } from 'vitest';

import { fixedBytes, TEST_ITEM_ID, TEST_USER_ID, TEST_VAULT_ID } from '~/test/crypto';

import * as aad from '../aad';
import { decrypt, encrypt } from '../aead';
import { fromBase64, toBase64, toHex } from '../codec';
import { CryptoError } from '../errors';
import { decryptJson, encryptJson, pad, unpad } from '../padding';
import { randomBytes, randomUniform } from '../random';
import { initSodium } from '../sodium';

beforeAll(async () => {
  await initSodium();
});

const key = () => fixedBytes('aead-key');
const text = (s: string) => new TextEncoder().encode(s);

describe('aead', () => {
  it('round-trips and uses the documented blob layout', () => {
    const blob = encrypt(key(), text('hello'), 'ctx');
    expect(blob[0]).toBe(0x01);
    expect(blob.length).toBe(1 + 24 + 5 + 16);
    expect(new TextDecoder().decode(decrypt(key(), blob, 'ctx'))).toBe('hello');
  });

  it('wraps a 32-byte key into exactly 73 bytes', () => {
    expect(encrypt(key(), fixedBytes('x'), 'ctx').length).toBe(73);
  });

  it('uses a fresh nonce each time', () => {
    expect(toHex(encrypt(key(), text('a'), 'c'))).not.toBe(toHex(encrypt(key(), text('a'), 'c')));
  });

  it('fails on tampered ciphertext, nonce or tag', () => {
    for (const index of [1, 30, 45]) {
      const blob = encrypt(key(), text('hello world'), 'ctx');
      blob[index] ^= 0x01;
      expect(() => decrypt(key(), blob, 'ctx')).toThrow(CryptoError);
    }
  });

  it('fails with the wrong AAD', () => {
    const blob = encrypt(key(), text('hello'), 'ctx-a');
    expect(() => decrypt(key(), blob, 'ctx-b')).toThrow(CryptoError);
  });

  it('fails with the wrong key', () => {
    const blob = encrypt(key(), text('hello'), 'ctx');
    expect(() => decrypt(fixedBytes('other'), blob, 'ctx')).toThrow(CryptoError);
  });

  it('rejects unknown versions and too-short blobs', () => {
    const blob = encrypt(key(), text('hello'), 'ctx');
    blob[0] = 0x02;
    expect(() => decrypt(key(), blob, 'ctx')).toThrow(/version/);
    expect(() => decrypt(key(), new Uint8Array(10), 'ctx')).toThrow(/short/);
  });

  it('rejects keys of the wrong length', () => {
    expect(() => encrypt(new Uint8Array(16), text('a'), 'c')).toThrow(CryptoError);
    expect(() => decrypt(new Uint8Array(16), new Uint8Array(60), 'c')).toThrow(CryptoError);
  });
});

describe('padding', () => {
  it('pads to 256-byte blocks and unpads', () => {
    expect(pad(new Uint8Array(1)).length).toBe(256);
    expect(pad(new Uint8Array(256)).length).toBe(512);
    expect(unpad(pad(text('abc')))).toEqual(text('abc'));
    expect(() => unpad(new Uint8Array(256))).toThrow(CryptoError);
  });

  it('hides lengths: 1 and 200 byte plaintexts give the same ciphertext length', () => {
    const a = encryptJson(key(), 'x', 'c');
    const b = encryptJson(key(), 'y'.repeat(190), 'c');
    expect(a.length).toBe(b.length);
    expect(a.length).toBe(1 + 24 + 256 + 16);
  });

  it('round-trips JSON and fails on wrong AAD', () => {
    const value = { title: 'Netflix', urls: ['https://netflix.com'], hidden: true };
    const blob = encryptJson(key(), value, 'c');
    expect(decryptJson(key(), blob, 'c')).toEqual(value);
    expect(() => decryptJson(key(), blob, 'd')).toThrow(CryptoError);
  });
});

describe('aad builders', () => {
  const U = TEST_USER_ID;
  const V = TEST_VAULT_ID;
  const I = TEST_ITEM_ID;
  it('produces the exact documented strings', () => {
    expect(aad.aadAccountKey(U, 1)).toBe(`fam/v1/ak/${U}/1/mp`);
    expect(aad.aadPrivateKey(U, 'enc', 2)).toBe(`fam/v1/sk/${U}/enc/2`);
    expect(aad.aadPrivateKey(U, 'sig', 2)).toBe(`fam/v1/sk/${U}/sig/2`);
    expect(aad.aadContacts(U, 3)).toBe(`fam/v1/contacts/${U}/3`);
    expect(aad.aadOwnVaultKey(V, 4, U)).toBe(`fam/v1/vk/${V}/4/${U}`);
    expect(aad.aadVaultMetadata(V, 4)).toBe(`fam/v1/meta/${V}/4`);
    expect(aad.aadVaultRoster(V, 4, 5)).toBe(`fam/v1/roster/${V}/4/5`);
    expect(aad.aadFolder(V, I, 4)).toBe(`fam/v1/folder/${V}/${I}/4`);
    expect(aad.aadItemKey(V, I, 4)).toBe(`fam/v1/ik/${V}/${I}/4`);
    expect(aad.aadItem(I, 7)).toBe(`fam/v1/item/${I}/7`);
  });

  it('lower-cases GUIDs and rejects malformed input', () => {
    expect(aad.aadItem(I.toUpperCase(), 1)).toBe(`fam/v1/item/${I}/1`);
    expect(() => aad.aadItem('not-a-guid', 1)).toThrow(CryptoError);
    expect(() => aad.aadItem(I, -1)).toThrow(CryptoError);
    expect(() => aad.aadItem(I, 1.5)).toThrow(CryptoError);
  });
});

describe('codec and random', () => {
  it('round-trips base64 and rejects garbage', () => {
    const bytes = randomBytes(40);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(toBase64(new Uint8Array([251, 255]))).toBe('+/8=');
    expect(() => fromBase64('***')).toThrow(CryptoError);
  });

  it('randomBytes returns the requested length; randomUniform stays in range', () => {
    expect(randomBytes(24).length).toBe(24);
    for (let i = 0; i < 200; i++) expect(randomUniform(5)).toBeLessThan(5);
    expect(() => randomUniform(0)).toThrow(RangeError);
    expect(() => randomUniform(1.5)).toThrow(RangeError);
  });
});

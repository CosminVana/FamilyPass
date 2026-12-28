import sodium from 'libsodium-wrappers-sumo';
import { beforeAll, describe, expect, it } from 'vitest';

import { fingerprint, initSodium, selfSignatureMessage, sign, toBase64 } from '~/crypto';
import type { UserPublicKeysResponse } from '~/store/api';
import { fixedBytes, makeTestAccount, TEST_OTHER_USER_ID } from '~/test/crypto';

import { pinCheck } from '../checkPins';

beforeAll(() => initSodium());

const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const bobFingerprint = () =>
  fingerprint(TEST_OTHER_USER_ID, bob().encPublicKey, bob().sigPublicKey);

function served(label = 'bob'): UserPublicKeysResponse {
  const account = makeTestAccount(label, TEST_OTHER_USER_ID);
  const secretKey = sodium.crypto_sign_seed_keypair(fixedBytes(`${label}/sig`)).privateKey;
  return {
    userId: TEST_OTHER_USER_ID,
    email: 'bob@example.com',
    displayName: 'Bob',
    publicEncryptionKey: toBase64(account.encPublicKey),
    publicSigningKey: toBase64(account.sigPublicKey),
    publicKeySignature: toBase64(
      sign(
        selfSignatureMessage(TEST_OTHER_USER_ID, 1, account.encPublicKey, account.sigPublicKey),
        secretKey,
      ),
    ),
    accountKeyVersion: 1,
  };
}

const pin = (fp: string, trust: 'tofu' | 'verified' | 'rejected' = 'tofu') => ({
  fingerprint: fp,
  trust,
  pinnedAt: '2026-01-01T00:00:00Z',
});

describe('pinCheck', () => {
  it('matches when the server serves the pinned keys', () => {
    expect(pinCheck(pin(bobFingerprint()), TEST_OTHER_USER_ID, served())).toBe('match');
    expect(pinCheck(pin(bobFingerprint(), 'verified'), TEST_OTHER_USER_ID, served())).toBe('match');
  });

  it('reports other keys as changed', () => {
    expect(pinCheck(pin(bobFingerprint()), TEST_OTHER_USER_ID, served('mallory'))).toBe('changed');
  });

  it('reports keys that fail the self-signature as changed', () => {
    const response = { ...served(), accountKeyVersion: 2 };
    expect(pinCheck(pin(bobFingerprint()), TEST_OTHER_USER_ID, response)).toBe('changed');
  });

  it('reports keys of another person as changed', () => {
    const response = { ...served(), userId: '33333333-4444-4555-8666-777777777777' };
    expect(pinCheck(pin(bobFingerprint()), TEST_OTHER_USER_ID, response)).toBe('changed');
  });
});

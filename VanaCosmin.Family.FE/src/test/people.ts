import sodium from 'libsodium-wrappers-sumo';

import { fingerprint, keyRing, selfSignatureMessage, sign, toBase64 } from '~/crypto';
import { type Contacts, decryptContactsData, encryptContactsData } from '~/hooks/useContacts';
import type { UserPublicKeysResponse } from '~/store';

import { fixedBytes } from './crypto';
import { setMockServerAccount } from './handlers/account';
import { setMockPeople } from './handlers/users';

export const RADU_ID = '7a7a7a7a-0000-4000-8000-000000000001';
export const ANA_ID = '7a7a7a7a-0000-4000-8000-000000000002';

export const encryptContacts = (contacts: Contacts) =>
  encryptContactsData({ contacts, vaults: new Map() });
export const noContacts = () => encryptContacts(new Map());
export const decryptContacts = (blob: string | null) => decryptContactsData(blob).contacts;

export interface TestPerson {
  response: UserPublicKeysResponse;
  fingerprint: string;
}

export function makeTestPerson({
  label = 'radu',
  userId = RADU_ID,
  email = 'radu@example.com',
  displayName = null as string | null,
  accountKeyVersion = 1,
} = {}): TestPerson {
  const enc = sodium.crypto_box_seed_keypair(fixedBytes(`person/${label}/enc`));
  const sig = sodium.crypto_sign_seed_keypair(fixedBytes(`person/${label}/sig`));
  const signature = sign(
    selfSignatureMessage(userId, accountKeyVersion, enc.publicKey, sig.publicKey),
    sig.privateKey,
  );
  return {
    response: {
      userId,
      email,
      displayName,
      publicEncryptionKey: toBase64(enc.publicKey),
      publicSigningKey: toBase64(sig.publicKey),
      publicKeySignature: toBase64(signature),
      accountKeyVersion,
    },
    fingerprint: fingerprint(userId, enc.publicKey, sig.publicKey),
  };
}

export const withBadSignature = (person: TestPerson): TestPerson => {
  const forged = sodium.from_base64(
    person.response.publicKeySignature,
    sodium.base64_variants.ORIGINAL,
  );
  forged[0] ^= 0xff;
  return { ...person, response: { ...person.response, publicKeySignature: toBase64(forged) } };
};

export const servePeople = (...people: TestPerson[]) =>
  setMockPeople(people.map((person) => person.response));

export function serveKeyRingAccount(encryptedContacts: string | null = noContacts()) {
  setMockServerAccount({
    keys: {
      userId: keyRing.userId,
      kdfAlgorithm: 'Argon2id',
      kdfSalt: 'AAAAAAAAAAAAAAAAAAAAAA==',
      kdfMemoryKiB: 65536,
      kdfIterations: 3,
      encryptedAccountKey: '',
      accountKeyCreatedAt: '2026-01-01T00:00:00Z',
      accountKeyVersion: keyRing.accountKeyVersion,
      masterPasswordVersion: 1,
      publicEncryptionKey: toBase64(keyRing.encPublicKey),
      publicSigningKey: toBase64(keyRing.sigPublicKey),
      publicKeySignature: '',
      encryptedPrivateEncryptionKey: '',
      encryptedPrivateSigningKey: '',
      encryptedContacts,
      rowVersion: 'AAAAAAAAD6A=',
    },
    vaults: [],
  });
}

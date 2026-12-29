import sodium from 'libsodium-wrappers-sumo';

import { initSodium, keyRing, type RosterSigner, sign, signingKeyPairFromSeed } from '~/crypto';
import type { AccountSecrets } from '~/crypto/keyRing';

export const TEST_USER_ID = '11111111-2222-4333-8444-555555555555';
export const TEST_OTHER_USER_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
export const TEST_VAULT_ID = '00112233-4455-6677-8899-aabbccddeeff';
export const TEST_ITEM_ID = 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f';
export const TEST_FOLDER_ID = '01234567-89ab-4def-8123-456789abcdef';

export function fixedBytes(label: string, length = 32): Uint8Array {
  return sodium.crypto_generichash(length, `test-fixture/${label}`, null);
}

export interface TestAccount extends AccountSecrets {
  encPublicKey: Uint8Array;
  sigPublicKey: Uint8Array;
}

export function makeTestAccount(label = 'alice', userId = TEST_USER_ID): TestAccount {
  const enc = sodium.crypto_box_seed_keypair(fixedBytes(`${label}/enc`));
  const sigSeed = fixedBytes(`${label}/sig`);
  const sig = sodium.crypto_sign_seed_keypair(sigSeed);
  return {
    userId,
    accountKeyVersion: 1,
    accountKey: fixedBytes(`${label}/ak`),
    encPrivateKey: enc.privateKey,
    sigSeed,
    encPublicKey: enc.publicKey,
    sigPublicKey: sig.publicKey,
  };
}

export const rosterSignerOf = (account: TestAccount): RosterSigner => ({
  userId: account.userId,
  encPublicKey: account.encPublicKey,
  sigPublicKey: account.sigPublicKey,
  sign: (message) => sign(message, signingKeyPairFromSeed(account.sigSeed).secretKey),
});

export { deriveMasterKeyLowCost, LOW_COST_KDF, mockKdfModule } from './lowCostKdf';

export async function unlockTestKeyRing(label = 'alice'): Promise<void> {
  await initSodium();
  keyRing.unlock(makeTestAccount(label));
}

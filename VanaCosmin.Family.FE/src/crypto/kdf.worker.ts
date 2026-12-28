/// <reference lib="webworker" />
import sodium from 'libsodium-wrappers-sumo';

export interface KdfRequest {
  password: Uint8Array;
  salt: Uint8Array;
  opsLimit: number;
  memLimit: number;
}

export type KdfResponse = { key: Uint8Array } | { error: string };

self.onmessage = async (event: MessageEvent<KdfRequest>) => {
  const { password, salt, opsLimit, memLimit } = event.data;
  try {
    await sodium.ready;
    const key = sodium.crypto_pwhash(
      32,
      password,
      salt,
      opsLimit,
      memLimit,
      sodium.crypto_pwhash_ALG_ARGON2ID13,
    );
    const response: KdfResponse = { key };
    self.postMessage(response, [key.buffer]);
  } catch (error) {
    const response: KdfResponse = { error: error instanceof Error ? error.message : 'KDF failed' };
    self.postMessage(response);
  } finally {
    sodium.memzero(password);
  }
};

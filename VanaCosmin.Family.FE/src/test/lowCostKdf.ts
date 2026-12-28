import sodium from 'libsodium-wrappers-sumo';

export const LOW_COST_KDF = { memLimit: 8 * 1024 * 1024, opsLimit: 1 } as const;

export function deriveMasterKeyLowCost(password: string, salt: Uint8Array): Uint8Array {
  return sodium.crypto_pwhash(
    32,
    password.normalize('NFKC'),
    salt,
    LOW_COST_KDF.opsLimit,
    LOW_COST_KDF.memLimit,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  );
}

export function mockKdfModule<T extends { assertKdfParamsInRange: (p: never) => void }>(
  original: T,
): T {
  return {
    ...original,
    deriveMasterKey: async (password: string, salt: Uint8Array, params: never) => {
      original.assertKdfParamsInRange(params);
      await sodium.ready;
      return deriveMasterKeyLowCost(password, salt);
    },
  };
}

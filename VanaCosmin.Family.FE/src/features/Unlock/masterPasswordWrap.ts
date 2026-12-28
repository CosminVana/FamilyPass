import {
  deriveMasterKey,
  KDF_DEFAULTS,
  KDF_SALT_LENGTH,
  type KdfParams,
  keyRing,
  randomBytes,
  toBase64,
  wipe,
} from '~/crypto';
import type { AccountKeysResponse, MasterPasswordWrapInput } from '~/store/api';

const KIB_PER_MIB = 1024;

export type DeriveMasterKey = (
  password: string,
  salt: Uint8Array,
  params: KdfParams,
) => Promise<Uint8Array>;

export async function buildMasterPasswordWrap(
  password: string,
  expectedMasterPasswordVersion: number,
  derive: DeriveMasterKey = deriveMasterKey,
): Promise<MasterPasswordWrapInput> {
  const salt = randomBytes(KDF_SALT_LENGTH);
  const masterKey = await derive(password, salt, KDF_DEFAULTS);
  try {
    return {
      newSalt: toBase64(salt),
      kdfMemoryKiB: KDF_DEFAULTS.memoryMiB * KIB_PER_MIB,
      kdfIterations: KDF_DEFAULTS.iterations,
      encryptedAccountKey: toBase64(keyRing.wrapAccountKey(masterKey)),
      expectedMasterPasswordVersion,
    };
  } finally {
    wipe(masterKey);
  }
}

export function needsKdfUpgrade(
  keys: Pick<AccountKeysResponse, 'kdfMemoryKiB' | 'kdfIterations'>,
  defaults: KdfParams = KDF_DEFAULTS,
): boolean {
  const memoryKiB = defaults.memoryMiB * KIB_PER_MIB;
  return (
    memoryKiB >= keys.kdfMemoryKiB &&
    defaults.iterations >= keys.kdfIterations &&
    (memoryKiB > keys.kdfMemoryKiB || defaults.iterations > keys.kdfIterations)
  );
}

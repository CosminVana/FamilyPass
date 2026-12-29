export const KDF_DEFAULTS = { memoryMiB: 128, iterations: 4 } as const;

export const KDF_RANGE = {
  memoryMiB: { min: 19, max: 512 },
  iterations: { min: 2, max: 10 },
} as const;

export const KDF_SALT_LENGTH = 16;
export const KDF_OUTPUT_LENGTH = 32;
export const MIB = 1024 * 1024;

export const FORMAT_VERSION = 0x01;

export const NONCE_LENGTH = 24;
export const TAG_LENGTH = 16;
export const KEY_LENGTH = 32;
export const MIN_BLOB_LENGTH = 1 + NONCE_LENGTH + TAG_LENGTH;
export const WRAPPED_KEY_LENGTH = 1 + NONCE_LENGTH + KEY_LENGTH + TAG_LENGTH;

export const PADDING_BLOCK = 256;

export const AUTH_KDF_CONTEXT = 'fam_auth';
export const AUTH_KDF_SUBKEY_ID = 1;

export const SEALED_PLAINTEXT_LENGTH = 16 + 4 + KEY_LENGTH;
export const SEALED_BOX_OVERHEAD = 48;
export const SEALED_VAULT_KEY_LENGTH = SEALED_PLAINTEXT_LENGTH + SEALED_BOX_OVERHEAD;

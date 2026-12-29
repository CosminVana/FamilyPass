import { v4 as uuidv4 } from 'uuid';

import {
  aadAccountKey,
  aadOwnVaultKey,
  aadPrivateKey,
  aadVaultMetadata,
  aadVaultRoster,
  deriveAuthKey,
  deriveMasterKey,
  encrypt,
  encryptJson,
  fingerprint,
  generateAccountKey,
  generateEncryptionKeyPair,
  generateSigningKeyPair,
  generateVaultKey,
  KDF_DEFAULTS,
  KDF_SALT_LENGTH,
  randomBytes,
  selfSignatureMessage,
  sign,
  signRoster,
  toBase64,
  type VaultMetadata,
  type VaultRoster,
  wipe,
} from '~/crypto';
import { encryptContactsFor } from '~/hooks/useContacts';
import type { RegistrationInput } from '~/store';
import { HUES } from '~/theme';

export const INITIAL_VERSION = 1;

export const PERSONAL_VAULT_NAME = 'My vault';
export const PERSONAL_VAULT_COLOUR = HUES.deep;

export type { VaultMetadata, VaultRoster };

export type RegistrationRequest = RegistrationInput;

export interface RegistrationSecrets {
  userId: string;
  accountKey: Uint8Array;
  encPrivateKey: Uint8Array;
  sigSeed: Uint8Array;
  vaultId: string;
  vaultKey: Uint8Array;
}

export interface Registration {
  request: RegistrationRequest;
  secrets: RegistrationSecrets;
}

export interface RegistrationValues {
  email: string;
  loginPassword: string;
  masterPassword: string;
}

export async function buildRegistration({
  email,
  loginPassword,
  masterPassword,
}: RegistrationValues): Promise<Registration> {
  const userId = uuidv4();
  const vaultId = uuidv4();
  const salt = randomBytes(KDF_SALT_LENGTH);
  const accountKey = generateAccountKey();
  const encryption = generateEncryptionKeyPair();
  const signing = generateSigningKeyPair();
  const vaultKey = generateVaultKey();
  const secrets: RegistrationSecrets = {
    userId,
    accountKey,
    encPrivateKey: encryption.privateKey,
    sigSeed: signing.seed,
    vaultId,
    vaultKey,
  };

  let masterKey: Uint8Array | undefined;
  let authKey: Uint8Array | undefined;
  try {
    masterKey = await deriveMasterKey(masterPassword, salt, KDF_DEFAULTS);
    authKey = deriveAuthKey(accountKey);

    const metadata: VaultMetadata = {
      name: PERSONAL_VAULT_NAME,
      colour: PERSONAL_VAULT_COLOUR,
      type: 'personal',
      owner: userId,
    };
    const { document: roster } = signRoster(
      { vaultId, keyVersion: INITIAL_VERSION, rosterVersion: INITIAL_VERSION },
      [
        {
          userId,
          permission: 'manage',
          fingerprint: fingerprint(userId, encryption.publicKey, signing.publicKey),
        },
      ],
      [],
      {
        userId,
        encPublicKey: encryption.publicKey,
        sigPublicKey: signing.publicKey,
        sign: (message) => sign(message, signing.secretKey),
      },
    );

    const request: RegistrationRequest = {
      email,
      loginPassword,
      authKey: toBase64(authKey),
      keyBundle: {
        userId,
        kdfSalt: toBase64(salt),
        kdfMemoryKiB: KDF_DEFAULTS.memoryMiB * 1024,
        kdfIterations: KDF_DEFAULTS.iterations,
        encryptedAccountKey: toBase64(
          encrypt(masterKey, accountKey, aadAccountKey(userId, INITIAL_VERSION)),
        ),
        publicEncryptionKey: toBase64(encryption.publicKey),
        publicSigningKey: toBase64(signing.publicKey),
        publicKeySignature: toBase64(
          sign(
            selfSignatureMessage(userId, INITIAL_VERSION, encryption.publicKey, signing.publicKey),
            signing.secretKey,
          ),
        ),
        encryptedPrivateEncryptionKey: toBase64(
          encrypt(accountKey, encryption.privateKey, aadPrivateKey(userId, 'enc', INITIAL_VERSION)),
        ),
        encryptedPrivateSigningKey: toBase64(
          encrypt(accountKey, signing.seed, aadPrivateKey(userId, 'sig', INITIAL_VERSION)),
        ),
        encryptedContacts: encryptContactsFor({
          accountKey,
          userId,
          accountKeyVersion: INITIAL_VERSION,
        }),
        personalVault: {
          id: vaultId,
          encryptedMetadata: toBase64(
            encryptJson(vaultKey, metadata, aadVaultMetadata(vaultId, INITIAL_VERSION)),
          ),
          encryptedRoster: toBase64(
            encryptJson(
              vaultKey,
              roster,
              aadVaultRoster(vaultId, INITIAL_VERSION, INITIAL_VERSION),
            ),
          ),
          encryptedVaultKey: toBase64(
            encrypt(accountKey, vaultKey, aadOwnVaultKey(vaultId, INITIAL_VERSION, userId)),
          ),
        },
      },
    };

    return { request, secrets };
  } catch (error) {
    discardSecrets(secrets);
    throw error;
  } finally {
    wipe(masterKey, authKey, signing.secretKey);
  }
}

export function discardSecrets(secrets: RegistrationSecrets): void {
  wipe(secrets.accountKey, secrets.encPrivateKey, secrets.sigSeed, secrets.vaultKey);
}

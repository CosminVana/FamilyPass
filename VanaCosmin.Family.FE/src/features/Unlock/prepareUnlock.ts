import {
  aadAccountKey,
  aadPrivateKey,
  assertKdfParamsInRange,
  CryptoError,
  decrypt,
  deriveMasterKey,
  encryptionPublicKey,
  fromBase64,
  KDF_SALT_LENGTH,
  KEY_LENGTH,
  keyRing,
  normalizeGuid,
  selfSignatureMessage,
  signingKeyPairFromSeed,
  verify,
  wipe,
} from '~/crypto';
import { decryptContactsData } from '~/hooks/useContacts';
import { rememberVersions } from '~/hooks/useVaultSummaries';
import type { PendingUnlock } from '~/security/sessionSecrets';
import type { AccountKeysResponse, VaultResponse } from '~/store';

import { openOwnVaults } from './ownVaults';
import { UnlockError } from './unlockError';

export { UnlockError, type UnlockFailure } from './unlockError';

export type PreparedUnlock = PendingUnlock & { userId: string };

const KIB_PER_MIB = 1024;

export async function prepareUnlock(
  masterPassword: string,
  keys: AccountKeysResponse,
  vaults: VaultResponse[],
): Promise<PreparedUnlock> {
  const params = readKdfParams(keys);

  const salt = decode(keys.kdfSalt);
  if (salt.length !== KDF_SALT_LENGTH) throw new UnlockError('integrity');
  const encryptedAccountKey = decode(keys.encryptedAccountKey);

  const masterKey = await deriveMasterKey(masterPassword, salt, params);
  const kept: Uint8Array[] = [];

  try {
    const userId = normalizeGuid(keys.userId);
    const version = keys.accountKeyVersion;

    let accountKey: Uint8Array;
    try {
      accountKey = decrypt(masterKey, encryptedAccountKey, aadAccountKey(userId, version));
    } catch {
      throw new UnlockError('wrongPassword');
    }
    kept.push(accountKey);
    if (accountKey.length !== KEY_LENGTH) throw new UnlockError('integrity');

    let encPrivateKey: Uint8Array;
    let sigSeed: Uint8Array;
    try {
      encPrivateKey = decrypt(
        accountKey,
        decode(keys.encryptedPrivateEncryptionKey),
        aadPrivateKey(userId, 'enc', version),
      );
      kept.push(encPrivateKey);
      sigSeed = decrypt(
        accountKey,
        decode(keys.encryptedPrivateSigningKey),
        aadPrivateKey(userId, 'sig', version),
      );
      kept.push(sigSeed);
    } catch {
      throw new UnlockError('integrity');
    }

    verifyPublicKeys(keys, userId, version, encPrivateKey, sigSeed);
    const openVaults = openOwnVaults(vaults, userId, accountKey, kept);

    return {
      userId,
      commit: () => {
        keyRing.unlock({ userId, accountKeyVersion: version, accountKey, encPrivateKey, sigSeed });
        openVaults.forEach(({ vaultId, keyVersion, key }) =>
          keyRing.addVaultKey(vaultId, keyVersion, key),
        );
        rememberKnownVersions(keys.encryptedContacts);
      },
      discard: () => wipe(...kept),
    };
  } catch (error) {
    wipe(...kept);
    throw error;
  } finally {
    wipe(masterKey);
  }
}

function rememberKnownVersions(encryptedContacts: string | null) {
  try {
    for (const [id, known] of decryptContactsData(encryptedContacts).vaults)
      rememberVersions({
        id,
        rosterVersion: known.rosterVersion,
        currentKeyVersion: known.keyVersion,
      });
  } catch {}
}

function decode(base64: string): Uint8Array {
  try {
    return fromBase64(base64);
  } catch {
    throw new UnlockError('integrity');
  }
}

function readKdfParams(keys: AccountKeysResponse) {
  const params = { memoryMiB: keys.kdfMemoryKiB / KIB_PER_MIB, iterations: keys.kdfIterations };
  if (keys.kdfAlgorithm !== 'Argon2id') throw new UnlockError('kdfOutOfRange');
  try {
    assertKdfParamsInRange(params);
  } catch (error) {
    if (error instanceof CryptoError) throw new UnlockError('kdfOutOfRange');
    throw error;
  }
  return params;
}

function verifyPublicKeys(
  keys: AccountKeysResponse,
  userId: string,
  version: number,
  encPrivateKey: Uint8Array,
  sigSeed: Uint8Array,
): void {
  const encPublicKey = encryptionPublicKey(encPrivateKey);
  const signing = signingKeyPairFromSeed(sigSeed);
  try {
    const storedEnc = decode(keys.publicEncryptionKey);
    const storedSig = decode(keys.publicSigningKey);
    const signature = decode(keys.publicKeySignature);
    const consistent =
      sameBytes(encPublicKey, storedEnc) &&
      sameBytes(signing.publicKey, storedSig) &&
      verify(signature, selfSignatureMessage(userId, version, storedEnc, storedSig), storedSig);
    if (!consistent) throw new UnlockError('integrity');
  } finally {
    wipe(signing.secretKey);
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export async function opensAccount(password: string, keys: AccountKeysResponse): Promise<boolean> {
  const params = readKdfParams(keys);
  const salt = decode(keys.kdfSalt);
  const masterKey = await deriveMasterKey(password, salt, params);
  try {
    const accountKey = decrypt(
      masterKey,
      decode(keys.encryptedAccountKey),
      aadAccountKey(normalizeGuid(keys.userId), keys.accountKeyVersion),
    );
    wipe(accountKey);
    return true;
  } catch {
    return false;
  } finally {
    wipe(masterKey);
  }
}

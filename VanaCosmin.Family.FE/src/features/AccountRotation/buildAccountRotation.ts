import {
  aadAccountKey,
  aadContacts,
  aadOwnVaultKey,
  aadPrivateKey,
  deriveAuthKey,
  encrypt,
  encryptJson,
  fingerprint,
  fromBase64,
  generateAccountKey,
  generateEncryptionKeyPair,
  generateSigningKeyPair,
  KDF_DEFAULTS,
  KDF_SALT_LENGTH,
  keyRing,
  type KnownVault,
  normalizeGuid,
  randomBytes,
  selfSignatureMessage,
  sign,
  toBase64,
  vaultKeyHash,
  wipe,
} from '~/crypto';
import { type DeriveMasterKey } from '~/features/Unlock/masterPasswordWrap';
import {
  buildRotation,
  type RotationIdentity,
  type RotationRecipient,
} from '~/features/VaultRotation/rotation';
import { managersOf } from '~/hooks/useVaultMembers';
import type {
  AccountKeysResponse,
  RotateAccountKeysInput,
  VaultRotationSnapshotResponse,
} from '~/store/api';

import type { RotationPlan } from './plan';

const KIB_PER_MIB = 1024;

export interface ManagedVaultRotation {
  vaultId: string;
  snapshot: VaultRotationSnapshotResponse;
  recipients: ReadonlyMap<string, RotationRecipient>;
}

export interface AccountRotationInput {
  newMasterPassword: string;
  keys: AccountKeysResponse;
  plan: RotationPlan;
  managed: ManagedVaultRotation[];
}

export interface BuiltAccountRotation {
  request: RotateAccountKeysInput;
  fingerprint: string;
  wipe(): void;
}

export class AccountRotationStop extends Error {
  readonly reason: 'keysChanged' | 'vaultUnavailable';

  constructor(reason: 'keysChanged' | 'vaultUnavailable') {
    super(`Account rotation stopped: ${reason}.`);
    this.name = 'AccountRotationStop';
    this.reason = reason;
  }
}

export async function buildAccountRotation(
  { newMasterPassword, keys, plan, managed }: AccountRotationInput,
  derive: DeriveMasterKey,
): Promise<BuiltAccountRotation> {
  const userId = keyRing.userId;
  const version = keyRing.accountKeyVersion;
  if (normalizeGuid(keys.userId) !== userId || keys.accountKeyVersion !== version)
    throw new AccountRotationStop('keysChanged');
  for (const vault of plan.others)
    if (!keyRing.hasVaultKey(vault.id, vault.membership.keyVersion))
      throw new AccountRotationStop('vaultUnavailable');

  const newVersion = version + 1;
  const accountKey = generateAccountKey();
  const encryption = generateEncryptionKeyPair();
  const signing = generateSigningKeyPair();
  const secrets: Uint8Array[] = [
    accountKey,
    encryption.privateKey,
    signing.seed,
    signing.secretKey,
  ];
  const clear = () => wipe(...secrets);

  try {
    const salt = randomBytes(KDF_SALT_LENGTH);
    const masterKey = await derive(newMasterPassword, salt, KDF_DEFAULTS);
    let encryptedAccountKey: Uint8Array;
    try {
      encryptedAccountKey = encrypt(masterKey, accountKey, aadAccountKey(userId, newVersion));
    } finally {
      wipe(masterKey);
    }
    const authKey = deriveAuthKey(accountKey);
    secrets.push(authKey);

    const newFingerprint = fingerprint(userId, encryption.publicKey, signing.publicKey);
    const identity: RotationIdentity = {
      wrapOwnVaultKey: (vaultKey, vaultId, keyVersion) =>
        encrypt(accountKey, vaultKey, aadOwnVaultKey(vaultId, keyVersion, userId)),
      sign: (message) => sign(message, signing.secretKey),
      fingerprint: newFingerprint,
    };

    const rotated: Record<string, KnownVault> = {};
    const vaultRotations = managed.map(({ vaultId, snapshot, recipients }) => {
      const built = buildRotation(vaultId, snapshot, recipients, identity);
      const { newKeyVersion: keyVersion, rosterVersion } = built.request;
      rotated[normalizeGuid(vaultId)] = {
        keyVersion,
        rosterVersion,
        keyHash: vaultKeyHash(vaultId, keyVersion, built.vaultKey),
        managers: managersOf(built.roster),
      };
      secrets.push(built.vaultKey, ...built.itemKeys.values());
      return { vaultId, rotation: built.request };
    });

    let contacts: string | null = null;
    if (keys.encryptedContacts !== null) {
      const document = keyRing.decryptJsonWithAccountKey<{ vaults?: Record<string, KnownVault> }>(
        fromBase64(keys.encryptedContacts),
        aadContacts(userId, version),
      );
      contacts = toBase64(
        encryptJson(
          accountKey,
          document.vaults ? { ...document, vaults: { ...document.vaults, ...rotated } } : document,
          aadContacts(userId, newVersion),
        ),
      );
    }

    const request: RotateAccountKeysInput = {
      expectedAccountKeyVersion: version,
      newAuthKey: toBase64(authKey),
      newSalt: toBase64(salt),
      kdfMemoryKiB: KDF_DEFAULTS.memoryMiB * KIB_PER_MIB,
      kdfIterations: KDF_DEFAULTS.iterations,
      encryptedAccountKey: toBase64(encryptedAccountKey),
      publicEncryptionKey: toBase64(encryption.publicKey),
      publicSigningKey: toBase64(signing.publicKey),
      publicKeySignature: toBase64(
        sign(
          selfSignatureMessage(userId, newVersion, encryption.publicKey, signing.publicKey),
          signing.secretKey,
        ),
      ),
      encryptedPrivateEncryptionKey: toBase64(
        encrypt(accountKey, encryption.privateKey, aadPrivateKey(userId, 'enc', newVersion)),
      ),
      encryptedPrivateSigningKey: toBase64(
        encrypt(accountKey, signing.seed, aadPrivateKey(userId, 'sig', newVersion)),
      ),
      encryptedContacts: contacts,
      ownVaultKeys: plan.others.map((vault) => ({
        vaultId: vault.id,
        keyVersion: vault.membership.keyVersion,
        encryptedVaultKey: toBase64(
          keyRing.rewrapVaultKey(vault.id, vault.membership.keyVersion, accountKey),
        ),
      })),
      vaultRotations,
      rotationPendingVaultIds: plan.others.map((vault) => vault.id),
    };
    return { request, fingerprint: newFingerprint, wipe: clear };
  } catch (error) {
    clear();
    throw error;
  }
}

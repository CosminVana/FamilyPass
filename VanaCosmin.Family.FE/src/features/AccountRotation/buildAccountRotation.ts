import {
  aadAccountKey,
  aadOwnVaultKey,
  aadPrivateKey,
  deriveAuthKey,
  encrypt,
  fingerprint,
  generateAccountKey,
  generateEncryptionKeyPair,
  generateSigningKeyPair,
  KDF_DEFAULTS,
  KDF_SALT_LENGTH,
  keyRing,
  type KnownVault,
  managersOf,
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
import { encryptContactsFor, mergeWithMemory, openContacts } from '~/hooks/useContacts';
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
  personal?: boolean;
}

export interface AccountRotationInput {
  newMasterPassword: string;
  keys: AccountKeysResponse;
  plan: RotationPlan;
  managed: ManagedVaultRotation[];
  expectedContacts: number;
}

export interface BuiltAccountRotation {
  request: RotateAccountKeysInput;
  fingerprint: string;
  contactsVersion: number;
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
  { newMasterPassword, keys, plan, managed, expectedContacts }: AccountRotationInput,
  derive: DeriveMasterKey,
): Promise<BuiltAccountRotation> {
  const userId = keyRing.userId;
  const version = keyRing.accountKeyVersion;
  if (normalizeGuid(keys.userId) !== userId || keys.accountKeyVersion !== version)
    throw new AccountRotationStop('keysChanged');
  for (const vault of plan.others)
    if (!keyRing.hasVaultKey(vault.id, vault.membership.keyVersion))
      throw new AccountRotationStop('vaultUnavailable');

  const known = mergeWithMemory(openContacts(keys.encryptedContacts, expectedContacts)).data;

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
    const authKey = deriveAuthKey(accountKey);
    secrets.push(authKey);

    const newFingerprint = fingerprint(userId, encryption.publicKey, signing.publicKey);
    const identity: RotationIdentity = {
      wrapOwnVaultKey: (vaultKey, vaultId, keyVersion) =>
        encrypt(accountKey, vaultKey, aadOwnVaultKey(vaultId, keyVersion, userId)),
      sign: (message) => sign(message, signing.secretKey),
      fingerprint: newFingerprint,
    };

    const vaults = new Map(known.vaults);
    const vaultRotations = managed.map(({ vaultId, snapshot, recipients, personal }) => {
      const built = buildRotation(vaultId, snapshot, recipients, identity, { personal });
      const { newKeyVersion: keyVersion, rosterVersion } = built.request;
      const record: KnownVault = {
        keyVersion,
        rosterVersion,
        keyHash: vaultKeyHash(vaultId, keyVersion, built.vaultKey),
        managers: managersOf(built.roster),
        rosterHash: built.history.previous,
      };
      if (known.vaults.size > 0) vaults.set(normalizeGuid(vaultId), record);
      secrets.push(built.vaultKey, ...built.itemKeys.values());
      return { vaultId, rotation: built.request };
    });

    const salt = randomBytes(KDF_SALT_LENGTH);
    const masterKey = await derive(newMasterPassword, salt, KDF_DEFAULTS);
    let encryptedAccountKey: Uint8Array;
    try {
      encryptedAccountKey = encrypt(masterKey, accountKey, aadAccountKey(userId, newVersion));
    } finally {
      wipe(masterKey);
    }

    const contactsVersion = known.version + 1;
    const encryptedContacts = encryptContactsFor(
      { accountKey, userId, accountKeyVersion: newVersion },
      { ...known, vaults, version: contactsVersion },
    );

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
      encryptedContacts,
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
    return { request, fingerprint: newFingerprint, contactsVersion, wipe: clear };
  } catch (error) {
    clear();
    throw error;
  }
}

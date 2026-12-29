import {
  aadAccountKey,
  aadItem,
  aadItemKey,
  aadOwnVaultKey,
  aadPrivateKey,
  normalizeGuid,
} from './aad';
import { decrypt, encrypt } from './aead';
import { CryptoError } from './errors';
import { deriveAuthKey, encryptionPublicKey, signingKeyPairFromSeed, vaultKeyHash } from './keys';
import { decryptJson, encryptJson } from './padding';
import { openVaultKey, sealVaultKey } from './seal';
import { sign as signMessage } from './signing';
import { getSodium } from './sodium';

export interface AccountSecrets {
  userId: string;
  accountKeyVersion: number;
  accountKey: Uint8Array;
  encPrivateKey: Uint8Array;
  sigSeed: Uint8Array;
}

export interface CandidateVaultKey {
  decryptJson<T>(blob: Uint8Array, aad: string): T;
  readonly hash: string;
}

interface HeldItemKey {
  key: Uint8Array;
  vaultId: string;
  vaultKeyVersion: number;
}

interface Session extends AccountSecrets {
  encPublicKey: Uint8Array;
  sigSecretKey: Uint8Array;
  authKey: Uint8Array;
}

let session: Session | undefined;
const vaultKeys = new Map<string, Map<number, Uint8Array>>();
const itemKeys = new Map<string, HeldItemKey>();
const lockListeners = new Set<() => void>();
const unlockListeners = new Set<() => void>();

const heldVaultKey = (vaultId: string, version: number) =>
  vaultKeys.get(normalizeGuid(vaultId))?.get(version);

function requireSession(): Session {
  if (!session) throw new CryptoError('The key ring is locked.');
  return session;
}

function openOwnVaultKey(vaultId: string, version: number, wrapped: Uint8Array): Uint8Array {
  const s = requireSession();
  return decrypt(s.accountKey, wrapped, aadOwnVaultKey(vaultId, version, s.userId));
}

function requireVaultKey(vaultId: string, version: number): Uint8Array {
  const key = heldVaultKey(vaultId, version);
  if (!key) throw new CryptoError('Vault key not available.');
  return key;
}

function requireItemKey(itemId: string): Uint8Array {
  const held = itemKeys.get(normalizeGuid(itemId));
  if (!held) throw new CryptoError('Item key not available.');
  return held.key;
}

function forgetVaultKeys(vaultId: string, matches: (version: number) => boolean) {
  const id = normalizeGuid(vaultId);
  vaultKeys.get(id)?.forEach((key, held, versions) => {
    if (!matches(held)) return;
    getSodium().memzero(key);
    versions.delete(held);
  });
  itemKeys.forEach((held, itemId) => {
    if (held.vaultId !== id || !matches(held.vaultKeyVersion)) return;
    getSodium().memzero(held.key);
    itemKeys.delete(itemId);
  });
}

function forgetEveryKey() {
  if (vaultKeys.size === 0 && itemKeys.size === 0) return;
  const sodium = getSodium();
  vaultKeys.forEach((versions) => versions.forEach((key) => sodium.memzero(key)));
  itemKeys.forEach(({ key }) => sodium.memzero(key));
  vaultKeys.clear();
  itemKeys.clear();
}

export const keyRing = {
  isUnlocked: () => session !== undefined,

  unlock(secrets: AccountSecrets): void {
    keyRing.lock(false);
    const signing = signingKeyPairFromSeed(secrets.sigSeed);
    session = {
      ...secrets,
      userId: normalizeGuid(secrets.userId),
      encPublicKey: encryptionPublicKey(secrets.encPrivateKey),
      sigSecretKey: signing.secretKey,
      authKey: deriveAuthKey(secrets.accountKey),
    };
    unlockListeners.forEach((listener) => listener());
  },

  lock(notify = true): void {
    if (session) {
      const sodium = getSodium();
      sodium.memzero(session.accountKey);
      sodium.memzero(session.encPrivateKey);
      sodium.memzero(session.sigSeed);
      sodium.memzero(session.sigSecretKey);
      sodium.memzero(session.authKey);
      session = undefined;
    }
    forgetEveryKey();
    if (notify) lockListeners.forEach((listener) => listener());
  },

  onLocked(listener: () => void): () => void {
    lockListeners.add(listener);
    return () => lockListeners.delete(listener);
  },

  onUnlocked(listener: () => void): () => void {
    unlockListeners.add(listener);
    return () => unlockListeners.delete(listener);
  },

  get userId() {
    return requireSession().userId;
  },
  get accountKeyVersion() {
    return requireSession().accountKeyVersion;
  },
  get encPublicKey() {
    return requireSession().encPublicKey.slice();
  },
  get sigPublicKey() {
    return requireSession().sigSecretKey.slice(32);
  },

  authKey: (): Uint8Array => requireSession().authKey.slice(),

  wrapAccountKey(masterKey: Uint8Array): Uint8Array {
    const s = requireSession();
    return encrypt(masterKey, s.accountKey, aadAccountKey(s.userId, s.accountKeyVersion));
  },

  wrapPrivateKey(kind: 'enc' | 'sig'): Uint8Array {
    const s = requireSession();
    return encrypt(
      s.accountKey,
      kind === 'enc' ? s.encPrivateKey : s.sigSeed,
      aadPrivateKey(s.userId, kind, s.accountKeyVersion),
    );
  },

  encryptWithAccountKey: (plaintext: Uint8Array, aad: string) =>
    encrypt(requireSession().accountKey, plaintext, aad),
  decryptWithAccountKey: (blob: Uint8Array, aad: string) =>
    decrypt(requireSession().accountKey, blob, aad),
  encryptJsonWithAccountKey: (value: unknown, aad: string) =>
    encryptJson(requireSession().accountKey, value, aad),
  decryptJsonWithAccountKey: <T>(blob: Uint8Array, aad: string) =>
    decryptJson<T>(requireSession().accountKey, blob, aad),

  sign: (message: string) => signMessage(message, requireSession().sigSecretKey),

  hasVaultKey: (vaultId: string, version: number) => !!heldVaultKey(vaultId, version),

  addVaultKey(vaultId: string, version: number, vaultKey: Uint8Array): void {
    requireSession();
    const id = normalizeGuid(vaultId);
    const versions = vaultKeys.get(id) ?? new Map<number, Uint8Array>();
    const previous = versions.get(version);
    if (previous) getSodium().memzero(previous);
    versions.set(version, vaultKey);
    vaultKeys.set(id, versions);
  },

  loadOwnVaultKey(vaultId: string, version: number, wrapped: Uint8Array): void {
    keyRing.addVaultKey(vaultId, version, openOwnVaultKey(vaultId, version, wrapped));
  },

  ownVaultKeyHash(vaultId: string, version: number, wrapped: Uint8Array): string {
    const vaultKey = openOwnVaultKey(vaultId, version, wrapped);
    try {
      return vaultKeyHash(vaultId, version, vaultKey);
    } finally {
      getSodium().memzero(vaultKey);
    }
  },

  acceptSealedVaultKey(
    vaultId: string,
    version: number,
    sealed: Uint8Array,
    check: (candidate: CandidateVaultKey) => boolean,
  ): 'accepted' | 'refused' | 'conflict' {
    const s = requireSession();
    const vaultKey = openVaultKey(sealed, s.encPublicKey, s.encPrivateKey, vaultId, version);
    let kept = false;
    try {
      const held = heldVaultKey(vaultId, version);
      if (held && !getSodium().memcmp(held, vaultKey)) return 'conflict';
      const passed = check({
        decryptJson: (blob, aad) => decryptJson(vaultKey, blob, aad),
        hash: vaultKeyHash(vaultId, version, vaultKey),
      });
      if (!passed) return 'refused';
      if (!held) {
        keyRing.addVaultKey(vaultId, version, vaultKey);
        kept = true;
      }
      return 'accepted';
    } finally {
      if (!kept) getSodium().memzero(vaultKey);
    }
  },

  vaultKeyHash: (vaultId: string, version: number): string =>
    vaultKeyHash(vaultId, version, requireVaultKey(vaultId, version)),

  sealVaultKeyFor(vaultId: string, version: number, recipientEncPublicKey: Uint8Array): Uint8Array {
    requireSession();
    return sealVaultKey(vaultId, version, requireVaultKey(vaultId, version), recipientEncPublicKey);
  },

  forgetKeysBefore: (vaultId: string, version: number): void =>
    forgetVaultKeys(vaultId, (held) => held < version),

  forgetVaultKey: (vaultId: string, version: number): void =>
    forgetVaultKeys(vaultId, (held) => held === version),

  wrapVaultKeyForSelf(vaultId: string, version: number): Uint8Array {
    const s = requireSession();
    return encrypt(
      s.accountKey,
      requireVaultKey(vaultId, version),
      aadOwnVaultKey(vaultId, version, s.userId),
    );
  },

  rewrapVaultKey(vaultId: string, version: number, accountKey: Uint8Array): Uint8Array {
    const s = requireSession();
    return encrypt(
      accountKey,
      requireVaultKey(vaultId, version),
      aadOwnVaultKey(vaultId, version, s.userId),
    );
  },

  encryptWithVaultKey: (vaultId: string, version: number, plaintext: Uint8Array, aad: string) =>
    encrypt(requireVaultKey(vaultId, version), plaintext, aad),
  decryptWithVaultKey: (vaultId: string, version: number, blob: Uint8Array, aad: string) =>
    decrypt(requireVaultKey(vaultId, version), blob, aad),
  encryptJsonWithVaultKey: (vaultId: string, version: number, value: unknown, aad: string) =>
    encryptJson(requireVaultKey(vaultId, version), value, aad),
  decryptJsonWithVaultKey: <T>(vaultId: string, version: number, blob: Uint8Array, aad: string) =>
    decryptJson<T>(requireVaultKey(vaultId, version), blob, aad),

  addItemKey(vaultId: string, vaultKeyVersion: number, itemId: string, itemKey: Uint8Array): void {
    requireSession();
    const id = normalizeGuid(itemId);
    const previous = itemKeys.get(id);
    if (previous) getSodium().memzero(previous.key);
    itemKeys.set(id, { key: itemKey, vaultId: normalizeGuid(vaultId), vaultKeyVersion });
  },

  loadItemKey(vaultId: string, vaultKeyVersion: number, itemId: string, wrapped: Uint8Array): void {
    const ik = decrypt(
      requireVaultKey(vaultId, vaultKeyVersion),
      wrapped,
      aadItemKey(vaultId, itemId, vaultKeyVersion),
    );
    keyRing.addItemKey(vaultId, vaultKeyVersion, itemId, ik);
  },

  wrapItemKey(vaultId: string, vaultKeyVersion: number, itemId: string): Uint8Array {
    return encrypt(
      requireVaultKey(vaultId, vaultKeyVersion),
      requireItemKey(itemId),
      aadItemKey(vaultId, itemId, vaultKeyVersion),
    );
  },

  encryptItem: (itemId: string, revision: number, payload: unknown) =>
    encryptJson(requireItemKey(itemId), payload, aadItem(itemId, revision)),
  decryptItem: <T>(itemId: string, revision: number, blob: Uint8Array) =>
    decryptJson<T>(requireItemKey(itemId), blob, aadItem(itemId, revision)),
};

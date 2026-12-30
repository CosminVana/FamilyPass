import { v4 as uuidv4 } from 'uuid';

import { CryptoError, fromBase64, generateItemKey, keyRing, toBase64 } from '~/crypto';
import { ensureVaultKey } from '~/hooks/useVaultSummaries';
import type {
  CreateItemInput,
  ItemResponse,
  ItemRevisionResponse,
  MoveItemInput,
  UpdateItemInput,
  VaultResponse,
} from '~/store';

import { type ItemPayload, type ItemPayloadInput, itemPayloadSchema } from './itemPayload';

export const MAX_ENCRYPTED_PAYLOAD_BYTES = 64 * 1024;

export class ItemTooLargeError extends Error {
  constructor() {
    super('The item is too large to store.');
    this.name = 'ItemTooLargeError';
  }
}

export type ItemFailure = 'key' | 'decryption' | 'format';

export interface VaultItem {
  status: 'ok';
  id: string;
  vaultId: string;
  folderId: string | null;
  revision: number;
  rowVersion: string;
  updatedAt: string;
  updatedByUserId: string;
  deletedAt: string | null;
  isFavorite: boolean;
  isOlder?: boolean;
  payload: ItemPayload;
  source: ItemResponse;
}

export interface BrokenItem {
  status: 'failed';
  id: string;
  vaultId: string;
  reason: ItemFailure;
  source: ItemResponse;
}

export type DecryptedItem = VaultItem | BrokenItem;

function openPayload(
  itemId: string,
  revision: number,
  blob: string,
): { payload: ItemPayload } | { failure: ItemFailure } {
  let plaintext: unknown;
  try {
    plaintext = keyRing.decryptItem<unknown>(itemId, revision, fromBase64(blob));
  } catch (error) {
    return { failure: error instanceof CryptoError ? 'decryption' : 'format' };
  }

  const parsed = itemPayloadSchema.safeParse(plaintext);
  return parsed.success ? { payload: parsed.data } : { failure: 'format' };
}

function openItemKey(vault: VaultResponse, item: ItemResponse) {
  const version = item.itemKeyVaultKeyVersion;
  if (version !== vault.currentKeyVersion)
    throw new CryptoError('The item is not under the current vault key.');
  ensureVaultKey(vault, version);
  keyRing.loadItemKey(item.vaultId, version, item.id, fromBase64(item.encryptedItemKey));
}

function decryptOne(vault: VaultResponse, item: ItemResponse): DecryptedItem {
  const broken = (reason: ItemFailure): BrokenItem => ({
    status: 'failed',
    id: item.id,
    vaultId: item.vaultId,
    reason,
    source: item,
  });

  try {
    openItemKey(vault, item);
  } catch {
    return broken('key');
  }

  const opened = openPayload(item.id, item.revision, item.encryptedPayload);
  if ('failure' in opened) return broken(opened.failure);

  return {
    status: 'ok',
    id: item.id,
    vaultId: item.vaultId,
    folderId: item.folderId,
    revision: item.revision,
    rowVersion: item.rowVersion,
    updatedAt: item.updatedAt,
    updatedByUserId: item.updatedByUserId,
    deletedAt: item.deletedAt,
    isFavorite: item.isFavorite,
    payload: opened.payload,
    source: item,
  };
}

const CHUNK_SIZE = 25;
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function decryptItems(
  vault: VaultResponse,
  items: ItemResponse[],
): Promise<DecryptedItem[]> {
  const result: DecryptedItem[] = [];
  for (const [index, item] of items.entries()) {
    if (index > 0 && index % CHUNK_SIZE === 0) await yieldToBrowser();
    result.push(decryptOne(vault, item));
  }
  return result;
}

export interface VersionOk {
  status: 'ok';
  revision: number;
  createdAt: string;
  createdByUserId: string;
  payload: ItemPayload;
}

export interface VersionBroken {
  status: 'failed';
  revision: number;
  createdAt: string;
  createdByUserId: string;
  reason: ItemFailure;
}

export type DecryptedRevision = VersionOk | VersionBroken;

export function decryptRevisions(
  vault: VaultResponse,
  item: ItemResponse,
  revisions: ItemRevisionResponse[],
): DecryptedRevision[] {
  let keyOpened = true;
  try {
    openItemKey(vault, item);
  } catch {
    keyOpened = false;
  }

  return revisions.map((version): DecryptedRevision => {
    const base = {
      revision: version.revision,
      createdAt: version.createdAt,
      createdByUserId: version.createdByUserId,
    };
    if (!keyOpened) return { ...base, status: 'failed', reason: 'key' };

    const opened = openPayload(item.id, version.revision, version.encryptedPayload);
    return 'failure' in opened
      ? { ...base, status: 'failed', reason: opened.failure }
      : { ...base, status: 'ok', payload: opened.payload };
  });
}

export interface NewItemEncryption {
  id: string;
  request: CreateItemInput;
}

function encryptPayload(itemId: string, revision: number, payload: ItemPayload): string {
  const blob = keyRing.encryptItem(itemId, revision, payload);
  if (blob.length > MAX_ENCRYPTED_PAYLOAD_BYTES) throw new ItemTooLargeError();
  return toBase64(blob);
}

export function encryptNewItem(
  vault: VaultResponse,
  input: ItemPayloadInput,
  folderId: string | null = null,
): NewItemEncryption {
  const payload = itemPayloadSchema.parse(input);
  const keyVersion = vault.currentKeyVersion;
  ensureVaultKey(vault, keyVersion);

  const id = uuidv4();
  keyRing.addItemKey(vault.id, keyVersion, id, generateItemKey());

  return {
    id,
    request: {
      vaultId: vault.id,
      id,
      folderId,
      encryptedItemKey: toBase64(keyRing.wrapItemKey(vault.id, keyVersion, id)),
      itemKeyVaultKeyVersion: keyVersion,
      encryptedPayload: encryptPayload(id, 1, payload),
    },
  };
}

export function encryptItemEdit(
  vault: VaultResponse,
  item: ItemResponse,
  input: ItemPayloadInput,
  folderId: string | null = item.folderId,
): UpdateItemInput {
  const payload = itemPayloadSchema.parse(input);
  openItemKey(vault, item);

  const revision = item.revision + 1;
  return {
    vaultId: item.vaultId,
    id: item.id,
    folderId,
    encryptedPayload: encryptPayload(item.id, revision, payload),
    revision,
    rowVersion: item.rowVersion,
  };
}

export function encryptItemMove(
  item: ItemResponse,
  payload: ItemPayload,
  target: VaultResponse,
  folderId: string | null = null,
): MoveItemInput {
  const keyVersion = target.currentKeyVersion;
  ensureVaultKey(target, keyVersion);
  keyRing.addItemKey(target.id, keyVersion, item.id, generateItemKey());

  return {
    id: item.id,
    sourceVaultId: item.vaultId,
    targetVaultId: target.id,
    folderId,
    revision: item.revision,
    encryptedItemKey: toBase64(keyRing.wrapItemKey(target.id, keyVersion, item.id)),
    itemKeyVaultKeyVersion: keyVersion,
    encryptedPayload: encryptPayload(item.id, item.revision + 1, payload),
  };
}

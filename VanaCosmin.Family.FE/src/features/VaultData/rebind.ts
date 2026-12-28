import type { ItemResponse } from '~/store';

import type { DecryptedItem } from './itemCrypto';
import type { VaultDataEntry } from './vaultDataStore';

const sameCiphertext = (a: ItemResponse, b: ItemResponse) =>
  a.id === b.id &&
  a.vaultId === b.vaultId &&
  a.revision === b.revision &&
  a.itemKeyVaultKeyVersion === b.itemKeyVaultKeyVersion &&
  a.encryptedItemKey === b.encryptedItemKey &&
  a.encryptedPayload === b.encryptedPayload;

function withSource(item: DecryptedItem, source: ItemResponse): DecryptedItem {
  if (item.source === source) return item;
  if (item.status === 'failed') return { ...item, source };
  return {
    ...item,
    folderId: source.folderId,
    rowVersion: source.rowVersion,
    updatedAt: source.updatedAt,
    updatedByUserId: source.updatedByUserId,
    deletedAt: source.deletedAt,
    isFavorite: source.isFavorite,
    source,
  };
}

export function rebindEntry(
  entry: VaultDataEntry | undefined,
  source: ItemResponse[] | undefined,
): VaultDataEntry | undefined {
  if (!entry || !source) return undefined;
  if (entry.source === source) return entry;
  if (entry.items.length !== source.length) return undefined;

  const byId = new Map(source.map((item) => [item.id, item]));
  const items: DecryptedItem[] = [];
  for (const item of entry.items) {
    const next = byId.get(item.id);
    if (!next || !sameCiphertext(item.source, next)) return undefined;
    items.push(withSource(item, next));
  }
  return { source, items };
}

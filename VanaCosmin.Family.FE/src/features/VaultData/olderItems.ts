import type { SeenItems } from '~/hooks/useContacts';
import { isOlderThanSeen } from '~/hooks/useSeenItems';

import type { DecryptedItem, VaultItem } from './itemCrypto';

export const isReadable = (item: DecryptedItem): item is VaultItem => item.status === 'ok';

export const markOlder = (items: DecryptedItem[], seen: SeenItems): DecryptedItem[] =>
  items.some((item) => isReadable(item) && isOlderThanSeen(seen, item))
    ? items.map((item) =>
        isReadable(item) && isOlderThanSeen(seen, item) ? { ...item, isOlder: true } : item,
      )
    : items;

export const olderItemIds = (items: readonly DecryptedItem[]) =>
  items.filter((item) => isReadable(item) && item.isOlder).map(({ id }) => id);

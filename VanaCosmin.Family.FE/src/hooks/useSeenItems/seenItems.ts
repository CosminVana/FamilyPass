import { normalizeGuid, type SeenItem } from '~/crypto';
import { contactsStore, type SeenItems, updateContactsData } from '~/hooks/useContacts';
import type { ThunkResult } from '~/store';

export const MAX_SEEN_ITEMS = 1000;
const FIRST_REVISION = 1;

export interface ItemRevision {
  id: string;
  revision: number;
}

export const isOlderThanSeen = (seen: SeenItems, { id, revision }: ItemRevision) =>
  revision < (seen.get(normalizeGuid(id))?.revision ?? FIRST_REVISION);

export function withNewRevisions(
  stored: SeenItems,
  items: readonly ItemRevision[],
  maxItems = MAX_SEEN_ITEMS,
): Map<string, SeenItem> | undefined {
  const listed = new Set(items.map(({ id }) => normalizeGuid(id)));
  const seen = new Map(stored);
  let changed = false;
  for (const item of items) {
    const id = normalizeGuid(item.id);
    const known = seen.get(id);
    if (item.revision <= (known?.revision ?? FIRST_REVISION)) continue;
    if (!known && seen.size >= maxItems) {
      const unlisted = [...seen.keys()].find((other) => !listed.has(other));
      if (!unlisted) continue;
      seen.delete(unlisted);
    }
    seen.delete(id);
    seen.set(id, { ...known, revision: item.revision });
    changed = true;
  }
  return changed ? seen : undefined;
}

export function withAcceptedRevision(
  stored: SeenItems,
  item: ItemRevision,
): Map<string, SeenItem> | undefined {
  const id = normalizeGuid(item.id);
  const known = stored.get(id);
  if (!known || item.revision >= known.revision) return undefined;
  return new Map(stored).set(id, {
    revision: item.revision,
    accepted: (known.accepted ?? 0) + 1,
  });
}

const updateSeenItems =
  (change: (seen: SeenItems) => Map<string, SeenItem> | undefined): ThunkResult<Promise<void>> =>
  async (dispatch) => {
    const session = contactsStore.session;
    await dispatch(
      updateContactsData((draft) => {
        if (contactsStore.session !== session) return false;
        const items = change(draft.items);
        if (!items) return false;
        draft.items = items;
      }),
    );
  };

export const rememberRevisions =
  (items: readonly ItemRevision[]): ThunkResult<Promise<void>> =>
  async (dispatch) => {
    if (withNewRevisions(contactsStore.getSnapshot().items, items))
      await dispatch(updateSeenItems((seen) => withNewRevisions(seen, items)));
  };

export const acceptRevision = (item: ItemRevision): ThunkResult<Promise<void>> =>
  updateSeenItems((seen) => withAcceptedRevision(seen, item));

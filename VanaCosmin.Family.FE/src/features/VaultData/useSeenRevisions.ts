import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { contactsStore } from '~/hooks/useContacts';
import { rememberRevisions } from '~/hooks/useSeenItems';
import { useAppDispatch } from '~/store';

import type { DecryptedItem } from './itemCrypto';
import { isReadable, markOlder, olderItemIds } from './olderItems';

type Options = { remember: boolean; refetch: () => unknown };

export function useSeenRevisions(
  items: DecryptedItem[] | undefined,
  { remember, refetch }: Options,
): DecryptedItem[] | undefined {
  const dispatch = useAppDispatch();
  const contacts = useSyncExternalStore(contactsStore.subscribe, contactsStore.getSnapshot);
  const ready = contacts.status === 'ready';

  const marked = useMemo(() => items && markOlder(items, contacts.items), [items, contacts.items]);
  const older = marked && olderItemIds(marked).join();

  useEffect(() => {
    if (older) refetch();
  }, [older, refetch]);

  useEffect(() => {
    if (!ready || !remember || !items) return;
    dispatch(rememberRevisions(items.filter(isReadable))).catch(() => undefined);
  }, [dispatch, ready, remember, items]);

  return marked;
}

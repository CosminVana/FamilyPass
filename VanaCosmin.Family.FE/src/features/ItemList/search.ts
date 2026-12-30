import type { ItemType } from '~/components/ItemTile';

export interface ListedItem {
  id: string;
  vaultId: string;
  folderId: string | null;
  isFavorite: boolean;
  isOlder?: boolean;
  payload: {
    type: ItemType;
    title: string;
    username: string;
    password: string;
    urls: string[];
    notes: string;
  };
}

export interface SearchEntry<T extends ListedItem = ListedItem> {
  item: T;
  text: string;
}

export const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export const byTitle = (a: ListedItem, b: ListedItem) =>
  collator.compare(a.payload.title, b.payload.title);

export function buildSearchIndex<T extends ListedItem>(items: T[]): SearchEntry<T>[] {
  return items.map((item) => ({
    item,
    text: fold(
      [item.payload.title, item.payload.username, ...item.payload.urls, item.payload.notes].join(
        '\n',
      ),
    ),
  }));
}

export const queryTerms = (query: string) => fold(query).split(/\s+/).filter(Boolean);

export function searchIndex<T extends ListedItem>(index: SearchEntry<T>[], query: string): T[] {
  const terms = queryTerms(query);
  return index
    .filter(({ text }) => terms.every((term) => text.includes(term)))
    .map(({ item }) => item);
}

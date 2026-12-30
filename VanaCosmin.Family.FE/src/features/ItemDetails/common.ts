import type { ItemType } from '~/components/ItemTile';

export interface DetailItem {
  id: string;
  vaultId: string;
  revision: number;
  updatedAt: string;
  updatedByUserId: string;
  isOlder?: boolean;
  payload: {
    type: ItemType;
    title: string;
    username: string;
    password: string;
    urls: string[];
    notes: string;
    customFields: { name: string; value: string; hidden: boolean }[];
  };
}

export function safeWebAddress(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return;

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso));

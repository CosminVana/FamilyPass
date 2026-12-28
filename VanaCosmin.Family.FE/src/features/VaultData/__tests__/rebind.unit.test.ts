import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault, serverItem } from '~/test/items';

import { decryptItems, encryptNewItem, type VaultItem } from '../itemCrypto';
import { rebindEntry } from '../rebind';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const login = (title: string) => ({ type: 'login' as const, title, password: 'secret' });

async function decryptedEntry() {
  const { vault } = makeTestVault({ id: TEST_VAULT_ID });
  const source = [
    serverItem(encryptNewItem(vault, login('GitHub')).request),
    serverItem(encryptNewItem(vault, login('Netflix')).request),
  ];
  return { vault, entry: { source, items: await decryptItems(vault, source) } };
}

describe('rebindEntry', () => {
  it('reuses the decrypted items when only metadata changed, with the new metadata', async () => {
    const { entry } = await decryptedEntry();
    const [github, netflix] = entry.source;
    const next = [
      { ...github, isFavorite: true },
      {
        ...netflix,
        folderId: 'folder',
        rowVersion: btoa('00000009'),
        deletedAt: '2026-12-15T10:00:00Z',
      },
    ];

    const rebound = rebindEntry(entry, next)!;

    expect(rebound.source).toBe(next);
    const [first, second] = rebound.items as VaultItem[];
    expect(first.payload).toBe((entry.items[0] as VaultItem).payload);
    expect(first).toMatchObject({ isFavorite: true, source: next[0] });
    expect(second).toMatchObject({
      folderId: 'folder',
      rowVersion: btoa('00000009'),
      deletedAt: '2026-12-15T10:00:00Z',
      source: next[1],
    });
  });

  it('keeps the entry as it is for the same list, and has nothing without one', async () => {
    const { entry } = await decryptedEntry();

    expect(rebindEntry(entry, entry.source)).toBe(entry);
    expect(rebindEntry(undefined, entry.source)).toBeUndefined();
    expect(rebindEntry(entry, undefined)).toBeUndefined();
  });

  it('asks for decryption when an item was added, removed or its ciphertext changed', async () => {
    const { vault, entry } = await decryptedEntry();
    const [github, netflix] = entry.source;
    const added = serverItem(encryptNewItem(vault, login('Spotify')).request);

    expect(rebindEntry(entry, [github, netflix, added])).toBeUndefined();
    expect(rebindEntry(entry, [github])).toBeUndefined();
    expect(rebindEntry(entry, [github, added])).toBeUndefined();
    expect(rebindEntry(entry, [github, { ...netflix, revision: 2 }])).toBeUndefined();
    expect(rebindEntry(entry, [github, { ...netflix, encryptedPayload: 'AAAA' }])).toBeUndefined();
    expect(rebindEntry(entry, [github, { ...netflix, encryptedItemKey: 'AAAA' }])).toBeUndefined();
    expect(rebindEntry(entry, [github, { ...netflix, itemKeyVaultKeyVersion: 2 }])).toBeUndefined();
  });

  it('carries a damaged item over with its new record', async () => {
    const { entry } = await decryptedEntry();
    const broken = {
      ...entry,
      items: [
        { ...entry.items[0], status: 'failed' as const, reason: 'key' as const },
        entry.items[1],
      ],
    };
    const next = [{ ...entry.source[0], isFavorite: true }, entry.source[1]];

    const rebound = rebindEntry(broken, next)!;

    expect(rebound.items[0]).toMatchObject({ status: 'failed', source: next[0] });
  });
});

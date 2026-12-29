import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault, serverItem } from '~/test/items';

import { decryptItems, encryptNewItem, type VaultItem } from '../itemCrypto';
import { isBehind, keyVersionsOf, rebindEntry } from '../rebind';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const KEYS = new Map([[TEST_VAULT_ID, 1]]);
const login = (title: string) => ({ type: 'login' as const, title, password: 'secret' });

async function decryptedEntry() {
  const { vault } = makeTestVault({ id: TEST_VAULT_ID });
  const source = [
    serverItem(encryptNewItem(vault, login('GitHub')).request),
    serverItem(encryptNewItem(vault, login('Netflix')).request),
  ];
  return { vault, entry: { source, keyVersions: KEYS, items: await decryptItems(vault, source) } };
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

    const rebound = rebindEntry(entry, next, KEYS)!;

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

    expect(rebindEntry(entry, entry.source, KEYS)).toBe(entry);
    expect(rebindEntry(undefined, entry.source, KEYS)).toBeUndefined();
    expect(rebindEntry(entry, undefined, KEYS)).toBeUndefined();
  });

  it('asks for decryption when an item was added, removed or its ciphertext changed', async () => {
    const { vault, entry } = await decryptedEntry();
    const [github, netflix] = entry.source;
    const added = serverItem(encryptNewItem(vault, login('Spotify')).request);

    expect(rebindEntry(entry, [github, netflix, added], KEYS)).toBeUndefined();
    expect(rebindEntry(entry, [github], KEYS)).toBeUndefined();
    expect(rebindEntry(entry, [github, added], KEYS)).toBeUndefined();
    expect(rebindEntry(entry, [github, { ...netflix, revision: 2 }], KEYS)).toBeUndefined();
    expect(
      rebindEntry(entry, [github, { ...netflix, encryptedPayload: 'AAAA' }], KEYS),
    ).toBeUndefined();
    expect(
      rebindEntry(entry, [github, { ...netflix, encryptedItemKey: 'AAAA' }], KEYS),
    ).toBeUndefined();
    expect(
      rebindEntry(entry, [github, { ...netflix, itemKeyVaultKeyVersion: 2 }], KEYS),
    ).toBeUndefined();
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

    const rebound = rebindEntry(broken, next, KEYS)!;

    expect(rebound.items[0]).toMatchObject({ status: 'failed', source: next[0] });
  });

  it('asks for decryption when the vault got another key, even for an unchanged list', async () => {
    const { entry } = await decryptedEntry();
    const rotated = new Map([[TEST_VAULT_ID, 2]]);

    expect(rebindEntry(entry, entry.source, rotated)).toBeUndefined();
    expect(rebindEntry(entry, [...entry.source], rotated)).toBeUndefined();
  });
});

describe('isBehind', () => {
  it('tells whether an item and its vault are at different key versions', async () => {
    const { vault, entry } = await decryptedEntry();

    expect(isBehind(entry.source, keyVersionsOf([vault]))).toBe(false);
    expect(isBehind(entry.source, keyVersionsOf([{ ...vault, currentKeyVersion: 2 }]))).toBe(true);
    expect(isBehind(entry.source, keyVersionsOf([]))).toBe(false);
  });
});

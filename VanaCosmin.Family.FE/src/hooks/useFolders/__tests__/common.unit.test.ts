import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { aadFolder, decryptJson, fromBase64, keyRing } from '~/crypto';
import { TEST_FOLDER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { serverFolder } from '~/test/folders';
import { makeTestVault } from '~/test/items';

import {
  buildFolderTree,
  decryptFolder,
  encryptFolderName,
  flattenFolderTree,
  type Folder,
  folderPath,
  folderSubtreeIds,
} from '../common';

const OTHER_FOLDER_ID = 'fedcba98-7654-4321-8fed-cba987654321';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const folder = (
  id: string,
  name: string | undefined,
  parentFolderId: string | null = null,
): Folder => ({
  id,
  vaultId: TEST_VAULT_ID,
  parentFolderId,
  name,
  source: {
    id,
    vaultId: TEST_VAULT_ID,
    parentFolderId,
    encryptedName: '',
    keyVersion: 1,
    rowVersion: '',
  },
});

const names = (folders: { folder: Folder; depth: number }[]) =>
  folders.map(({ folder: f, depth }) => `${'-'.repeat(depth)}${f.name ?? f.id}`);

describe('folder name encryption', () => {
  it('round-trips under the vault key with the folder AAD, padded', () => {
    const { vault, vaultKey } = makeTestVault({ keyVersion: 3 });

    const { encryptedName, keyVersion } = encryptFolderName(vault, TEST_FOLDER_ID, 'Banking');

    expect(keyVersion).toBe(3);
    expect(
      decryptJson(vaultKey, fromBase64(encryptedName), aadFolder(TEST_VAULT_ID, TEST_FOLDER_ID, 3)),
    ).toEqual({ name: 'Banking' });
    const short = encryptFolderName(vault, TEST_FOLDER_ID, 'A').encryptedName;
    expect(fromBase64(short).length).toBe(fromBase64(encryptedName).length);

    const opened = decryptFolder(vault, {
      id: TEST_FOLDER_ID,
      vaultId: TEST_VAULT_ID,
      parentFolderId: null,
      encryptedName,
      keyVersion,
      rowVersion: 'AAAAAAAAAAE=',
    });
    expect(opened).toMatchObject({ id: TEST_FOLDER_ID, vaultId: TEST_VAULT_ID, name: 'Banking' });
  });

  it('leaves a name copied to another folder or vault unnamed instead of failing', () => {
    const { vault } = makeTestVault();
    const stored = serverFolder(vault, TEST_FOLDER_ID, 'Banking');
    const other = makeTestVault({ id: '99887766-5544-4332-8110-ffeeddccbbaa' }).vault;

    expect(decryptFolder(vault, { ...stored, id: OTHER_FOLDER_ID }).name).toBeUndefined();
    expect(decryptFolder(other, { ...stored, vaultId: other.id }).name).toBeUndefined();
    expect(decryptFolder(vault, { ...stored, encryptedName: 'AAAA' }).name).toBeUndefined();
    expect(decryptFolder(vault, stored).name).toBe('Banking');
  });

  it('leaves a folder put back to an earlier vault key version unnamed', () => {
    const stored = serverFolder(makeTestVault().vault, TEST_FOLDER_ID, 'Banking');
    const { vault } = makeTestVault({ keyVersion: 2 });
    expect(keyRing.hasVaultKey(vault.id, 1)).toBe(true);

    expect(decryptFolder(vault, stored).name).toBeUndefined();
  });

  it('refuses to encrypt or decrypt while the key ring is locked', () => {
    const { vault } = makeTestVault();
    const stored = serverFolder(vault, TEST_FOLDER_ID, 'Banking');
    keyRing.lock();

    expect(() => encryptFolderName(vault, TEST_FOLDER_ID, 'Banking')).toThrow();
    expect(decryptFolder(vault, stored).name).toBeUndefined();
  });
});

describe('buildFolderTree', () => {
  it('nests folders under their parents and sorts each level by name', () => {
    const folders = [
      folder('b', 'Work'),
      folder('a', 'banking'),
      folder('c', 'Taxes', 'a'),
      folder('d', 'Cards', 'a'),
      folder('e', '2026', 'c'),
    ];

    expect(names(flattenFolderTree(buildFolderTree(folders)))).toEqual([
      'banking',
      '-Cards',
      '-Taxes',
      '--2026',
      'Work',
    ]);
  });

  it('shows orphans, self-parents and cycles at the top level, each folder once', () => {
    const folders = [
      folder('orphan', 'Orphan', 'gone'),
      folder('self', 'Self', 'self'),
      folder('x', 'Loop X', 'y'),
      folder('y', 'Loop Y', 'x'),
      folder('z', undefined),
    ];

    const flat = flattenFolderTree(buildFolderTree(folders));

    expect(flat.map(({ folder: f }) => f.id).toSorted()).toEqual(['orphan', 'self', 'x', 'y', 'z']);
    expect(names(flat).filter((name) => !name.startsWith('-'))).toEqual(
      expect.arrayContaining(['Orphan', 'Self']),
    );
    expect(names(flat)).toEqual(expect.arrayContaining(['Loop X', '-Loop Y']));
  });
});

describe('folderSubtreeIds and folderPath', () => {
  const folders = [
    folder('a', 'A'),
    folder('b', 'B', 'a'),
    folder('c', 'C', 'b'),
    folder('d', 'D'),
    folder('x', 'X', 'y'),
    folder('y', 'Y', 'x'),
  ];

  it('collects a folder and everything below it', () => {
    expect([...folderSubtreeIds(folders, 'a')].toSorted()).toEqual(['a', 'b', 'c']);
    expect([...folderSubtreeIds(folders, 'c')]).toEqual(['c']);
    expect([...folderSubtreeIds(folders, 'x')].toSorted()).toEqual(['x', 'y']);
  });

  it('walks from the top level down to a folder', () => {
    expect(folderPath(folders, 'c').map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(folderPath(folders, 'missing')).toEqual([]);
    expect(folderPath(folders, 'x').map((f) => f.id)).toEqual(['y', 'x']);
  });
});

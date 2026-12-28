import { describe, expect, it } from 'vitest';

import type { DecryptedItem } from '~/features/VaultData/itemCrypto';
import type { Folder } from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

import { defaultSelection, exportProblem, exportVaults, toExportEntries } from '../selection';

const summary = (id: string, type: VaultSummary['type'], name?: string) =>
  ({ id, type, name }) as VaultSummary;

const ok = (id: string, vaultId: string, title: string, folderId: string | null = null) =>
  ({
    status: 'ok',
    id,
    vaultId,
    folderId,
    isFavorite: id === 'i1',
    updatedAt: '2026-12-01T00:00:00Z',
    payload: {
      type: 'login',
      title,
      username: 'u',
      password: 'p',
      urls: [],
      notes: '',
      customFields: [],
      totpSecret: null,
    },
  }) as unknown as DecryptedItem;

const broken = (id: string, vaultId: string) =>
  ({ status: 'failed', id, vaultId, reason: 'decryption' }) as unknown as DecryptedItem;

const vaults = exportVaults(
  [
    summary('mine', 'Personal', 'My vault'),
    summary('team', 'Shared', 'Team'),
    summary('fam', 'Family'),
  ],
  [
    ok('i1', 'mine', 'Zoo'),
    ok('i2', 'mine', 'Bank', 'f1'),
    broken('i3', 'mine'),
    ok('i4', 'team', 'Wi-Fi'),
  ],
);

describe('exportVaults', () => {
  it('counts readable items and marks shared and family vaults', () => {
    expect(vaults.map((v) => [v.id, v.itemCount, v.shared])).toEqual([
      ['mine', 2, false],
      ['team', 1, true],
      ['fam', 0, true],
    ]);
  });

  it('selects the personal vault by default', () => {
    expect([...defaultSelection(vaults)]).toEqual(['mine']);
  });
});

describe('toExportEntries', () => {
  const items = [
    ok('i1', 'mine', 'Zoo'),
    ok('i2', 'mine', 'Bank', 'f1'),
    broken('i3', 'mine'),
    ok('i4', 'team', 'Wi-Fi'),
  ];
  const folders = [{ id: 'f1', vaultId: 'mine', name: 'Money' }] as Folder[];

  it('exports only the selected vaults, sorted, with folder names, and counts unreadable items', () => {
    const { entries, skipped } = toExportEntries(
      items,
      vaults,
      new Set(['mine']),
      folders,
      'Unnamed',
    );

    expect(entries.map((e) => [e.vault, e.title, e.folder, e.favorite])).toEqual([
      ['My vault', 'Bank', 'Money', false],
      ['My vault', 'Zoo', null, true],
    ]);
    expect(skipped).toBe(1);
  });

  it('names a vault without a name', () => {
    const fam = exportVaults([summary('fam', 'Family')], [ok('i9', 'fam', 'Router')]);
    expect(
      toExportEntries([ok('i9', 'fam', 'Router')], fam, new Set(['fam']), [], 'Unnamed').entries[0]
        .vault,
    ).toBe('Unnamed');
  });
});

describe('exportProblem', () => {
  const base = {
    format: 'encryptedJson' as const,
    selected: new Set(['mine']),
    plainAcknowledged: false,
    filePassword: 'tidal-ember-gravel-forty',
    confirmPassword: 'tidal-ember-gravel-forty',
    score: 4,
  };

  it('allows a strong, confirmed file password', () => {
    expect(exportProblem(base)).toBeUndefined();
  });

  it('needs a selection', () => {
    expect(exportProblem({ ...base, selected: new Set() })).toBe('nothingSelected');
  });

  it('needs a strong, matching file password for the encrypted format', () => {
    expect(exportProblem({ ...base, score: 2 })).toBe('weakFilePassword');
    expect(exportProblem({ ...base, filePassword: '' })).toBe('weakFilePassword');
    expect(exportProblem({ ...base, confirmPassword: 'other' })).toBe('filePasswordsDiffer');
  });

  it('never allows a plain export without the acknowledgement', () => {
    expect(exportProblem({ ...base, format: 'csv' })).toBe('plainNotAcknowledged');
    expect(exportProblem({ ...base, format: 'json' })).toBe('plainNotAcknowledged');
    expect(
      exportProblem({ ...base, format: 'csv', plainAcknowledged: true, filePassword: '' }),
    ).toBeUndefined();
  });
});

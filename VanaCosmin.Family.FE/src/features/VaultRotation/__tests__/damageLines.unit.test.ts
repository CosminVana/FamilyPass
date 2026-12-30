import { describe, expect, it } from 'vitest';

import translation from '~/locales/en/translation.json';

import type { DamagedItem, VaultDamage } from '../damage';
import { damageLines } from '../damageLines';

const damage = (overrides: Partial<VaultDamage>): VaultDamage => ({
  vaultId: 'vault',
  vaultName: 'Home',
  details: false,
  items: [],
  folderIds: [],
  ...overrides,
});
const item = (overrides: Partial<DamagedItem>): DamagedItem => ({
  id: 'item',
  title: null,
  part: 'content',
  deleted: false,
  ...overrides,
});
const history = { part: 'history', title: 'Netflix' } as const;

describe('damageLines', () => {
  it.each<[string, Partial<VaultDamage>, { what: string; to: string }]>([
    ['a damaged item', { items: [item({})] }, { what: 'damageItem', to: '/items/item' }],
    [
      'an older version',
      { items: [item(history)] },
      { what: 'damageVersion', to: '/items/item/history' },
    ],
    [
      'an older version of an item whose own content is unknown',
      { items: [item({ part: 'history' })] },
      { what: 'damageItem', to: '/items/item' },
    ],
    [
      'an older version of an item in the trash',
      { items: [item({ ...history, deleted: true })] },
      { what: 'damageTrashedVersion', to: '/items/trash' },
    ],
    [
      'a folder',
      { folderIds: ['folder'] },
      { what: 'damageFolder', to: '/items?vault=vault&folder=folder' },
    ],
    ["the vault's details", { details: true }, { what: 'damageDetails', to: '/vaults/vault' }],
  ])('leads to %s', (_, overrides, expected) => {
    expect(damageLines(damage(overrides))).toEqual([expect.objectContaining(expected)]);
  });

  it('counts the damaged items in the trash on one line', () => {
    const lines = damageLines(
      damage({ items: [item({ id: 'a', deleted: true }), item({ id: 'b', deleted: true })] }),
    );

    expect(lines).toEqual([
      expect.objectContaining({ what: 'damageTrashedItem', count: 2, to: '/items/trash' }),
    ]);
  });

  it('has a text for everything it can say', () => {
    const texts = translation as Record<string, string>;
    const lines = damageLines(
      damage({
        details: true,
        folderIds: ['folder'],
        items: [
          item({}),
          item({ id: 'b', deleted: true }),
          item({ id: 'c', ...history }),
          item({ id: 'd', ...history, deleted: true }),
        ],
      }),
    );

    expect(lines).toHaveLength(6);
    for (const { what, fix } of lines) {
      expect(texts[what] ?? texts[`${what}_other`]).toBeTruthy();
      expect(texts[fix]).toBeTruthy();
    }
    expect(new Set(lines.map((line) => line.id)).size).toBe(6);
  });
});

import { describe, expect, it } from 'vitest';

import { testVaultSummary } from '~/test/items';

import { shareModeFor, shareTargets } from '../common';

describe('shareModeFor', () => {
  it('moves only from vaults the user manages and copies otherwise', () => {
    expect(shareModeFor({ permission: 'Manage' })).toBe('move');
    expect(shareModeFor({ permission: 'Edit' })).toBe('copy');
    expect(shareModeFor({ permission: 'View' })).toBe('copy');
    expect(shareModeFor(undefined)).toBe('copy');
  });
});

describe('shareTargets', () => {
  const vault = (id: string, overrides = {}) => testVaultSummary({ id, name: id, ...overrides });

  it('lists other vaults where the user can add items, My vault first', () => {
    const vaults = [
      vault('b-shared', { type: 'Shared', permission: 'Edit' }),
      vault('view-only', { type: 'Shared', permission: 'View' }),
      vault('source', { type: 'Shared', permission: 'Manage' }),
      vault('a-family', { type: 'Family', permission: 'Manage' }),
      vault('blocked', { type: 'Shared', permission: 'Manage', problem: 'rollback' }),
      vault('mine', { type: 'Personal', permission: 'Manage' }),
      vault('a-shared', { type: 'Shared', permission: 'Manage' }),
    ];

    expect(shareTargets(vaults, 'SOURCE').map((v) => v.id)).toEqual([
      'mine',
      'a-shared',
      'b-shared',
      'a-family',
    ]);
  });
});

import { describe, expect, it } from 'vitest';

import { daysLeft, deletedByWording, emptyTrashPlan, failedVaults, retentionDays } from '../common';

const NOW = Date.parse('2026-12-15T12:00:00Z');

describe('daysLeft', () => {
  it('counts a started day as a day', () => {
    expect(daysLeft('2027-01-14T12:00:00Z', NOW)).toBe(30);
    expect(daysLeft('2026-12-16T00:00:00Z', NOW)).toBe(1);
  });

  it('is 0 when the item is due, and never negative', () => {
    expect(daysLeft('2026-12-15T12:00:00Z', NOW)).toBe(0);
    expect(daysLeft('2026-12-01T12:00:00Z', NOW)).toBe(0);
  });
});

describe('retentionDays', () => {
  it('reads the period the server applies from a trashed item', () => {
    expect(
      retentionDays(
        [
          { deletedAt: '2026-12-01T10:00:00Z', purgeAt: null },
          { deletedAt: '2026-12-01T10:00:00Z', purgeAt: '2027-01-15T10:00:00Z' },
        ],
        30,
      ),
    ).toBe(45);
  });

  it('falls back while nothing says', () => {
    expect(retentionDays([], 30)).toBe(30);
    expect(retentionDays([{ deletedAt: '2026-12-01T10:00:00Z', purgeAt: null }], 30)).toBe(30);
  });
});

describe('emptyTrashPlan', () => {
  const vaults = [
    { id: 'mine', permission: 'Manage' },
    { id: 'shared', permission: 'Edit' },
    { id: 'viewed', permission: 'View' },
  ];

  it('counts only the items of vaults where the member may delete for good', () => {
    const items = [
      { vaultId: 'mine' },
      { vaultId: 'mine' },
      { vaultId: 'shared' },
      { vaultId: 'viewed' },
    ];

    expect(emptyTrashPlan(items, vaults)).toEqual({ vaultIds: ['mine', 'shared'], count: 3 });
  });

  it('has nothing to do for an empty trash or View only', () => {
    expect(emptyTrashPlan([], vaults)).toEqual({ vaultIds: [], count: 0 });
    expect(emptyTrashPlan([{ vaultId: 'viewed' }], vaults)).toEqual({ vaultIds: [], count: 0 });
  });
});

describe('failedVaults', () => {
  it('lists the vaults whose call did not succeed', () => {
    expect(
      failedVaults([
        { vaultId: 'a', result: 'done' },
        { vaultId: 'b', result: 'forbidden' },
        { vaultId: 'c', result: 'failed' },
      ]),
    ).toEqual(['b', 'c']);
  });
});

describe('deletedByWording', () => {
  const ME = 'AAAAAAAA-0000-0000-0000-000000000001';
  const ANA = 'aaaaaaaa-0000-0000-0000-000000000002';
  const nameOf = (id: string) => (id === ANA ? 'Ana' : undefined);

  it('says "you" for the signed-in user, whatever the case of the id', () => {
    expect(deletedByWording(ME.toLowerCase(), ME, nameOf)).toEqual({ key: 'trashDeletedByYou' });
  });

  it('names another member', () => {
    expect(deletedByWording(ANA, ME, nameOf)).toEqual({ key: 'trashDeletedByName', name: 'Ana' });
  });

  it('keeps the generic wording for a former member or members that could not be loaded', () => {
    expect(deletedByWording('bbbbbbbb-0000-0000-0000-000000000003', ME, nameOf)).toEqual({
      key: 'trashDeleted',
    });
    expect(deletedByWording(ANA, ME, () => undefined)).toEqual({ key: 'trashDeleted' });
  });

  it('keeps the generic wording when nobody was recorded', () => {
    expect(deletedByWording(null, ME, nameOf)).toEqual({ key: 'trashDeleted' });
    expect(deletedByWording(undefined, ME, nameOf)).toEqual({ key: 'trashDeleted' });
  });

  it('does not say "you" while the user is unknown', () => {
    expect(deletedByWording(ME, undefined, () => undefined)).toEqual({ key: 'trashDeleted' });
  });
});

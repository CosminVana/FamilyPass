import { describe, expect, it } from 'vitest';

import type { VaultResponse } from '~/store';
import { TEST_OTHER_USER_ID, TEST_USER_ID } from '~/test/crypto';

import {
  hasUnfinishedRemoval,
  metadataMatches,
  peopleLosingAccess,
  rosterIssues,
} from '../integrity';

const THIRD_USER_ID = '12345678-90ab-4cde-8f01-234567890abc';

describe('rosterIssues', () => {
  const roster = [
    { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: 'f1' },
    { userId: TEST_OTHER_USER_ID, permission: 'view' as const, fingerprint: 'f2' },
  ];

  it('accepts members the roster lists with the same permission, whatever the ID case', () => {
    const issues = rosterIssues(roster, [
      { userId: TEST_USER_ID.toUpperCase(), permission: 'Manage' },
      { userId: TEST_OTHER_USER_ID, permission: 'View' },
    ]);

    expect(issues.size).toBe(0);
  });

  it('flags a member no manager added and a permission the server changed', () => {
    const issues = rosterIssues(roster, [
      { userId: TEST_USER_ID, permission: 'Manage' },
      { userId: TEST_OTHER_USER_ID, permission: 'Edit' },
      { userId: THIRD_USER_ID, permission: 'View' },
    ]);

    expect(issues.get(TEST_OTHER_USER_ID)).toBe('permissionDiffers');
    expect(issues.get(THIRD_USER_ID)).toBe('notInRoster');
    expect(issues.has(TEST_USER_ID)).toBe(false);
  });

  it('tells apart someone a manager removed and the server lists again', () => {
    const issues = rosterIssues(
      roster,
      [{ userId: THIRD_USER_ID, permission: 'View' }],
      [{ userId: THIRD_USER_ID.toUpperCase(), keyVersion: 1 }],
    );

    expect(issues.get(THIRD_USER_ID)).toBe('removed');
  });

  it('does not flag someone the roster lists but the server no longer does (removed)', () => {
    expect(rosterIssues(roster, [{ userId: TEST_USER_ID, permission: 'Manage' }]).size).toBe(0);
  });
});

describe('unfinished removals', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const self = { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: 'f1' };
  const other = { userId: TEST_OTHER_USER_ID, permission: 'view' as const, fingerprint: 'f2' };
  const both = [{ userId: TEST_USER_ID }, { userId: TEST_OTHER_USER_ID.toUpperCase() }];
  const vault = { roster: [self, other], removed: [], currentKeyVersion: 2 };

  it('finds nobody when the server and the roster list the same people', () => {
    expect(peopleLosingAccess(vault, both, now)).toEqual([]);
    expect(hasUnfinishedRemoval({ ...vault, memberCount: 2 }, now)).toBe(false);
  });

  it('finds someone the server no longer lists', () => {
    expect(peopleLosingAccess(vault, [self], now)).toEqual([TEST_OTHER_USER_ID]);
    expect(hasUnfinishedRemoval({ ...vault, memberCount: 1 }, now)).toBe(true);
  });

  it('finds someone replaced by a stranger, although the count is the same', () => {
    expect(peopleLosingAccess(vault, [self, { userId: THIRD_USER_ID }], now)).toEqual([
      TEST_OTHER_USER_ID,
    ]);
  });

  it('finds someone whose access end has passed, although the server still lists them', () => {
    const until = (expiresAt: string) => ({ ...vault, roster: [self, { ...other, expiresAt }] });

    expect(peopleLosingAccess(until('2027-01-01T00:00:00Z'), both, now)).toEqual([
      TEST_OTHER_USER_ID,
    ]);
    expect(hasUnfinishedRemoval({ ...until('2027-01-01T00:00:00Z'), memberCount: 2 }, now)).toBe(
      true,
    );
    expect(peopleLosingAccess(until('2027-01-02T00:00:00Z'), both, now)).toEqual([]);
  });

  it('counts a removed person until the vault has a key they never held', () => {
    const removedAt = (keyVersion: number) => ({
      roster: [self],
      removed: [{ userId: TEST_OTHER_USER_ID, keyVersion }],
      currentKeyVersion: 2,
    });

    expect(peopleLosingAccess(removedAt(2), [self], now)).toEqual([TEST_OTHER_USER_ID]);
    expect(hasUnfinishedRemoval({ ...removedAt(2), memberCount: 1 }, now)).toBe(true);
    expect(peopleLosingAccess(removedAt(1), [self], now)).toEqual([]);
    expect(hasUnfinishedRemoval({ ...removedAt(1), memberCount: 1 }, now)).toBe(false);
  });
});

describe('metadataMatches', () => {
  const FAMILY_ID = '0f1e2d3c-4b5a-4968-8776-655443322110';
  const familyVault = {
    type: 'Family',
    ownerUserId: null,
    ownerFamilyId: FAMILY_ID,
  } as VaultResponse;
  const metadata = { name: 'Family', colour: '#5E9E3C', type: 'family' as const, owner: FAMILY_ID };

  it('accepts a family vault whose metadata names the family', () => {
    expect(metadataMatches(familyVault, metadata)).toBe(true);
    expect(metadataMatches(familyVault, { ...metadata, owner: FAMILY_ID.toUpperCase() })).toBe(
      true,
    );
  });

  it('refuses a family vault posing as shared, or owned by another family or a user', () => {
    expect(metadataMatches(familyVault, { ...metadata, type: 'shared' })).toBe(false);
    expect(metadataMatches(familyVault, { ...metadata, owner: TEST_OTHER_USER_ID })).toBe(false);
    expect(
      metadataMatches({ ...familyVault, type: 'Shared', ownerUserId: TEST_USER_ID }, metadata),
    ).toBe(false);
  });
});

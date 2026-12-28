import { describe, expect, it } from 'vitest';

import type { VaultResponse } from '~/store';
import { TEST_OTHER_USER_ID, TEST_USER_ID } from '~/test/crypto';

import { metadataMatches, rosterIssues } from '../integrity';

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

  it('does not flag someone the roster lists but the server no longer does (removed)', () => {
    expect(rosterIssues(roster, [{ userId: TEST_USER_ID, permission: 'Manage' }]).size).toBe(0);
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

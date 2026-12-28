import { describe, expect, it } from 'vitest';

import type { FamilyInvitationResponse, FamilyMemberResponse } from '~/store';

import { canCreateFamilyVault, familyCandidates, waitingInvitees } from '../vaults';

const ME = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const KID = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const ANA = '11111111-2222-4333-8444-555555555555';

const member = (
  userId: string,
  displayName: string | null,
  email: string,
): FamilyMemberResponse => ({
  userId,
  email,
  displayName,
  role: 'Member',
  joinedAt: '2026-01-01T00:00:00Z',
  vaultIds: [],
});

const invitation = (email: string, expired: boolean) =>
  ({ id: email, email, expired }) as unknown as FamilyInvitationResponse;

describe('familyCandidates', () => {
  const family = [
    member(ME, 'Me', 'me@example.com'),
    member(KID, null, 'zed@example.com'),
    member(ANA, 'Ana', 'ana@example.com'),
  ];

  it('lists the family members not in the vault, without the viewer, by name', () => {
    expect(familyCandidates(family, [], ME)).toEqual([
      { userId: ANA, name: 'Ana', email: 'ana@example.com' },
      { userId: KID, name: 'zed@example.com', email: 'zed@example.com' },
    ]);
  });

  it('leaves out people already in the vault, whatever the case of their ID', () => {
    expect(familyCandidates(family, [ME, KID.toUpperCase()], ME).map((c) => c.userId)).toEqual([
      ANA,
    ]);
  });
});

describe('waitingInvitees and canCreateFamilyVault', () => {
  it('lists open family invitations as people who can be added after joining', () => {
    expect(
      waitingInvitees([invitation('new@example.com', false), invitation('old@example.com', true)]),
    ).toEqual(['new@example.com']);
  });

  it('lets only the Owner and Admins create family vaults', () => {
    expect(canCreateFamilyVault('Owner')).toBe(true);
    expect(canCreateFamilyVault('Admin')).toBe(true);
    expect(canCreateFamilyVault('Member')).toBe(false);
    expect(canCreateFamilyVault(undefined)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import type { RosterMember } from '~/hooks/useVaultSummaries';
import type { VaultMemberResponse } from '~/store';

import { handOverCandidates, isVaultOwner } from '../handOver';

const OWNER = 'aaaaaaaa-1111-4111-8111-111111111111';
const ANA = 'bbbbbbbb-2222-4222-8222-222222222222';
const BEN = 'cccccccc-3333-4333-8333-333333333333';

const member = (
  userId: string,
  extra: Partial<VaultMemberResponse> = {},
): Pick<VaultMemberResponse, 'userId' | 'permission' | 'status' | 'expiresAt'> => ({
  userId,
  permission: 'Manage',
  status: 'Active',
  expiresAt: null,
  ...extra,
});
const entry = (userId: string, extra: Partial<RosterMember> = {}): RosterMember => ({
  userId,
  permission: 'manage',
  fingerprint: userId,
  ...extra,
});
const vault = (...roster: RosterMember[]) => ({
  ownerUserId: OWNER.toUpperCase(),
  roster: [entry(OWNER), ...roster],
});

describe('isVaultOwner', () => {
  it('knows the owner in any case, and that a family vault has none', () => {
    expect(isVaultOwner(vault(), OWNER)).toBe(true);
    expect(isVaultOwner(vault(), ANA)).toBe(false);
    expect(isVaultOwner({ ownerUserId: null }, OWNER)).toBe(false);
    expect(isVaultOwner(vault(), undefined)).toBe(false);
    expect(isVaultOwner(undefined, OWNER)).toBe(false);
  });
});

describe('handOverCandidates', () => {
  it('offers the other managers', () => {
    const members = [member(OWNER), member(ANA), member(BEN.toUpperCase())];

    expect(handOverCandidates(vault(entry(ANA), entry(BEN)), members)).toEqual(members.slice(1));
  });

  it.each([
    ['who can only edit', member(ANA, { permission: 'Edit' })],
    ['who was only invited', member(ANA, { status: 'Invited' })],
    ['who waits for the key', member(ANA, { status: 'PendingKey' })],
    ['whose access ends', member(ANA, { expiresAt: '2027-01-01T00:00:00Z' })],
  ])('leaves out a person %s', (_case, ana) => {
    expect(handOverCandidates(vault(entry(ANA)), [member(OWNER), ana])).toEqual([]);
  });

  it.each([
    ['does not name', []],
    ['names as an editor', [entry(ANA, { permission: 'edit' })]],
    ['gives an end date', [entry(ANA, { expiresAt: '2027-01-01T00:00:00Z' })]],
  ])('leaves out a manager the signed member list %s', (_case, roster) => {
    expect(handOverCandidates(vault(...roster), [member(OWNER), member(ANA)])).toEqual([]);
  });
});

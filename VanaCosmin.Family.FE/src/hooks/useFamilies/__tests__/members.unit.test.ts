import { describe, expect, it } from 'vitest';

import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { FamilyMemberResponse } from '~/store';

import {
  addableVaults,
  canChangeRole,
  canRemoveMember,
  memberName,
  vaultsToRotate,
} from '../members';

const FAMILY = '11111111-2222-4333-8444-555555555555';
const ME = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const KID = '66666666-7777-4888-8999-aaaaaaaaaaaa';

const member = (userId: string, role: FamilyMemberResponse['role']): FamilyMemberResponse => ({
  userId,
  email: `${role.toLowerCase()}@example.com`,
  displayName: null,
  role,
  joinedAt: '2026-01-01T00:00:00Z',
  vaultIds: [],
});

const vault = (id: string, overrides: Partial<VaultSummary> = {}) =>
  ({
    id,
    type: 'Family',
    ownerFamilyId: FAMILY,
    ownerUserId: null,
    permission: 'Manage',
    rotationPending: false,
    roster: [{ userId: ME, permission: 'manage', fingerprint: 'f' }],
    ...overrides,
  }) as VaultSummary;

describe('memberName', () => {
  it('prefers the display name, then the email', () => {
    expect(memberName({ displayName: ' Ana ', email: 'ana@example.com' })).toBe('Ana');
    expect(memberName({ displayName: null, email: 'ana@example.com' })).toBe('ana@example.com');
  });
});

describe('permissions', () => {
  it('lets the owner and admins change roles, never the owners', () => {
    expect(canChangeRole('Admin', member(KID, 'Member'))).toBe(true);
    expect(canChangeRole('Owner', member(KID, 'Admin'))).toBe(true);
    expect(canChangeRole('Admin', member(KID, 'Owner'))).toBe(false);
    expect(canChangeRole('Member', member(KID, 'Member'))).toBe(false);
    expect(canChangeRole(undefined, member(KID, 'Member'))).toBe(false);
  });

  it('lets the owner and admins remove others but not the owner or themselves', () => {
    expect(canRemoveMember('Admin', ME, member(KID, 'Member'))).toBe(true);
    expect(canRemoveMember('Owner', ME, member(KID, 'Admin'))).toBe(true);
    expect(canRemoveMember('Admin', ME, member(KID, 'Owner'))).toBe(false);
    expect(canRemoveMember('Admin', ME, member(ME.toUpperCase(), 'Admin'))).toBe(false);
    expect(canRemoveMember('Member', ME, member(KID, 'Member'))).toBe(false);
  });
});

describe('vaultsToRotate', () => {
  it('rotates at once only the vaults the remover manages and can open', () => {
    const vaults = [
      vault('a'),
      vault('b', { permission: 'Edit' }),
      vault('c', { problem: 'noKey' }),
      vault('d'),
    ];
    expect(vaultsToRotate(['A', 'b', 'c'], vaults).map((v) => v.id)).toEqual(['a']);
  });
});

describe('addableVaults', () => {
  it('offers the managed family vaults that do not list the member yet', () => {
    const vaults = [
      vault('a'),
      vault('b', {
        roster: [
          { userId: ME, permission: 'manage', fingerprint: 'f' },
          { userId: KID.toUpperCase(), permission: 'view', fingerprint: 'g' },
        ],
      }),
      vault('c', { permission: 'View' }),
    ];
    expect(addableVaults(vaults, FAMILY, { userId: KID }).map((v) => v.id)).toEqual(['a']);
  });
});

import { describe, expect, it } from 'vitest';

import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { FamilyMemberResponse } from '~/store';

import {
  blockingVaults,
  deleteConfirmed,
  familySettingsView,
  settingsOutcome,
  transferCandidates,
} from '../settings';

const ME = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const ANA = '11111111-2222-4333-8444-555555555555';
const ZED = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const BEA = '22222222-3333-4444-8555-666666666666';

const member = (
  userId: string,
  role: FamilyMemberResponse['role'],
  displayName: string,
): FamilyMemberResponse => ({
  userId,
  email: `${displayName.toLowerCase()}@example.com`,
  displayName,
  role,
  joinedAt: '2026-01-01T00:00:00Z',
  vaultIds: [],
});

describe('familySettingsView (per role)', () => {
  it('lets the Owner rename, transfer and delete but not leave', () => {
    expect(familySettingsView('Owner')).toEqual({
      canRename: true,
      canTransfer: true,
      canDelete: true,
      canLeave: false,
    });
  });

  it('lets an Admin rename and leave, a Member only leave', () => {
    expect(familySettingsView('Admin')).toEqual({
      canRename: true,
      canTransfer: false,
      canDelete: false,
      canLeave: true,
    });
    expect(familySettingsView('Member')).toEqual({
      canRename: false,
      canTransfer: false,
      canDelete: false,
      canLeave: true,
    });
    expect(familySettingsView(undefined).canLeave).toBe(false);
  });
});

describe('transferCandidates', () => {
  it('lists the other members, Admins first, then by name', () => {
    const members = [
      member(ME, 'Owner', 'Me'),
      member(ZED, 'Member', 'Zed'),
      member(BEA, 'Admin', 'Bea'),
      member(ANA, 'Member', 'Ana'),
    ];
    expect(transferCandidates(members, ME.toUpperCase()).map((m) => m.userId)).toEqual([
      BEA,
      ANA,
      ZED,
    ]);
  });
});

describe('settingsOutcome (409 handling)', () => {
  it('reads the blocking vaults of a 409', () => {
    expect(settingsOutcome({ status: 409, data: { result: { vaultIds: [ANA, 3] } } })).toEqual({
      result: 'blocked',
      vaultIds: [ANA],
    });
  });

  it('treats a 409 without vaults as a conflict, and maps other statuses', () => {
    expect(settingsOutcome({ status: 409, data: { result: { vaultIds: [] } } })).toEqual({
      result: 'conflict',
    });
    expect(settingsOutcome({ status: 403 })).toEqual({ result: 'forbidden' });
    expect(settingsOutcome({ status: 404 })).toEqual({ result: 'forbidden' });
    expect(settingsOutcome({ status: 400 })).toEqual({ result: 'invalid' });
    expect(settingsOutcome(new Error('offline'))).toEqual({ result: 'failed' });
  });
});

describe('blockingVaults and deleteConfirmed', () => {
  it('names the vaults this device knows and marks the others unknown', () => {
    const vaults = [{ id: ANA, name: 'Parents' } as VaultSummary];
    expect(blockingVaults([ANA.toUpperCase(), ZED], vaults)).toEqual([
      { id: ANA.toUpperCase(), name: 'Parents', known: true },
      { id: ZED, name: undefined, known: false },
    ]);
  });

  it('wants the family name typed, ignoring case and outer spaces', () => {
    expect(deleteConfirmed('  the vanas ', 'The Vanas')).toBe(true);
    expect(deleteConfirmed('Vanas', 'The Vanas')).toBe(false);
  });
});

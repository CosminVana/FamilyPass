import { describe, expect, it } from 'vitest';

import type { AccountDeletionBlockersResponse, DeletionMembershipResponse } from '~/store';
import { deletionBlockers } from '~/store';

import {
  canDeleteAccount,
  deletionSteps,
  emailMatches,
  membershipAction,
  readyToConfirm,
} from '../steps';

const membership = (
  overrides: Partial<DeletionMembershipResponse> = {},
): DeletionMembershipResponse => ({
  vaultId: 'v1',
  vaultType: 'Shared',
  permission: 'Edit',
  status: 'Active',
  lastManager: false,
  expired: false,
  ...overrides,
});

const blockers = (
  overrides: Partial<AccountDeletionBlockersResponse> = {},
): AccountDeletionBlockersResponse => ({
  personalVaultId: 'mine',
  ownedVaultIds: [],
  memberships: [],
  ownedFamilies: [],
  canDelete: false,
  ...overrides,
});

const names: Record<string, string> = { mine: 'My vault', s1: 'Streaming', v1: 'Cabin' };
const nameOf = (id: string) => names[id];

describe('membershipAction', () => {
  it('leaves, declines, hands over or waits', () => {
    expect(membershipAction(membership())).toBe('leave');
    expect(membershipAction(membership({ status: 'Invited' }))).toBe('decline');
    expect(membershipAction(membership({ permission: 'Manage', lastManager: true }))).toBe(
      'handOver',
    );
    expect(membershipAction(membership({ lastManager: true, expired: true }))).toBe('wait');
  });
});

describe('deletionSteps', () => {
  it('lists every blocker in the order of 7.15, with names this device knows', () => {
    const steps = deletionSteps(
      blockers({
        ownedVaultIds: ['s1'],
        memberships: [membership(), membership({ vaultId: 'unknown', status: 'Invited' })],
        ownedFamilies: [
          { familyId: 'f1', name: 'Vana family', otherMemberCount: 2, vaultCount: 1 },
          { familyId: 'f2', name: 'Just me', otherMemberCount: 0, vaultCount: 0 },
        ],
      }),
      nameOf,
    );

    expect(steps.map((step) => [step.key, step.done])).toEqual([
      ['sharedVaults', false],
      ['otherVaults', false],
      ['families', false],
      ['myVault', false],
    ]);
    expect(steps[0].entries).toEqual([{ kind: 'ownedVault', vaultId: 's1', name: 'Streaming' }]);
    expect(steps[1].entries).toEqual([
      { kind: 'membership', vaultId: 'v1', name: 'Cabin', vaultType: 'Shared', action: 'leave' },
      {
        kind: 'membership',
        vaultId: 'unknown',
        name: undefined,
        vaultType: 'Shared',
        action: 'decline',
      },
    ]);
    expect(steps[2].entries).toEqual([
      { kind: 'family', familyId: 'f1', name: 'Vana family', action: 'transfer' },
      { kind: 'family', familyId: 'f2', name: 'Just me', action: 'delete' },
    ]);
  });

  it('progresses as blockers are resolved', () => {
    const steps = deletionSteps(blockers(), nameOf);

    expect(steps.filter((step) => step.done).map((step) => step.key)).toEqual([
      'sharedVaults',
      'otherVaults',
      'families',
    ]);
    expect(readyToConfirm(blockers())).toBe(true);
    expect(readyToConfirm(blockers({ memberships: [membership({ expired: true })] }))).toBe(false);
  });
});

describe('final confirmation', () => {
  const ready = blockers();

  it('needs the account email, ignoring case and spaces', () => {
    expect(emailMatches(' Ana@Example.com ', 'ana@example.com')).toBe(true);
    expect(emailMatches('ana@example.co', 'ana@example.com')).toBe(false);
    expect(emailMatches('', undefined)).toBe(false);
  });

  it('enables the button only when every step is done and both confirmations are given', () => {
    const input = {
      blockers: ready,
      typedEmail: 'ana@example.com',
      email: 'ana@example.com',
      acknowledged: true,
    };

    expect(canDeleteAccount(input)).toBe(true);
    expect(canDeleteAccount({ ...input, acknowledged: false })).toBe(false);
    expect(canDeleteAccount({ ...input, typedEmail: 'bob@example.com' })).toBe(false);
    expect(canDeleteAccount({ ...input, blockers: undefined })).toBe(false);
    expect(canDeleteAccount({ ...input, blockers: blockers({ ownedVaultIds: ['s1'] }) })).toBe(
      false,
    );
  });
});

describe('deletionBlockers', () => {
  it('reads the blockers of a 409 and nothing else', () => {
    const result = blockers({ ownedVaultIds: ['s1'] });

    expect(deletionBlockers({ status: 409, data: { isValid: false, result } })).toEqual(result);
    expect(deletionBlockers({ status: 403, data: { result } })).toBeUndefined();
    expect(
      deletionBlockers({ status: 409, data: { result: { rowVersion: 'x' } } }),
    ).toBeUndefined();
    expect(deletionBlockers(undefined)).toBeUndefined();
  });
});

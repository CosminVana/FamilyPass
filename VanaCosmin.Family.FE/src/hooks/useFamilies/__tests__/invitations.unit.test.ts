import { describe, expect, it } from 'vitest';

import type { InvitationPlans } from '~/hooks/useContacts';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { SentFamilyInvitationResponse } from '~/store';

import {
  answerProblem,
  groupPlannedInvites,
  invitationPlan,
  invitationProblem,
  inviteEmailProblem,
  invitesFor,
  pendingPlannedInvites,
  plannableVaults,
  plannedVaults,
} from '../invitations';

const FAMILY = '11111111-2222-4333-8444-555555555555';
const BOB = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const ME = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';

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

describe('inviteEmailProblem', () => {
  it('needs an email address', () => {
    expect(inviteEmailProblem(' bob@example.com ')).toBeUndefined();
    expect(inviteEmailProblem('  ')).toBe('required');
    expect(inviteEmailProblem('bob')).toBe('invalid');
    expect(inviteEmailProblem(`${'a'.repeat(250)}@example.com`)).toBe('invalid');
  });
});

describe('plannableVaults', () => {
  it('offers only family vaults the inviter manages that passed their checks', () => {
    const vaults = [
      vault('a'),
      vault('b', { permission: 'Edit' }),
      vault('c', { problem: 'mismatch' }),
      vault('d', { rotationPending: true }),
      vault('e', { ownerFamilyId: BOB }),
      vault('f', { type: 'Shared', ownerFamilyId: null }),
    ];
    expect(plannableVaults(vaults, FAMILY).map((v) => v.id)).toEqual(['a']);
  });

  it('sends the selection with its permissions', () => {
    expect(
      plannedVaults(
        new Map([
          ['a', 'Edit'],
          ['b', 'View'],
        ]),
      ),
    ).toEqual([
      { vaultId: 'a', permission: 'Edit' },
      { vaultId: 'b', permission: 'View' },
    ]);
  });
});

describe('invitationProblem', () => {
  const open = { state: 'Pending', emailMatches: true, emailConfirmed: true } as const;

  it('lets the invited, confirmed address answer an open invitation', () => {
    expect(invitationProblem(open)).toBeUndefined();
  });

  it('explains closed invitations first, then another address, then an unconfirmed one', () => {
    expect(invitationProblem({ ...open, state: 'Expired', emailMatches: false })).toBe('gone');
    expect(invitationProblem({ ...open, state: 'Revoked' })).toBe('gone');
    expect(invitationProblem({ ...open, state: 'Declined' })).toBe('gone');
    expect(invitationProblem({ ...open, state: 'Accepted' })).toBe('accepted');
    expect(invitationProblem({ ...open, emailMatches: false, emailConfirmed: false })).toBe(
      'mismatch',
    );
    expect(invitationProblem({ ...open, emailConfirmed: false })).toBe('unconfirmed');
  });

  it('maps the API error keys of an answer', () => {
    expect(answerProblem({ EmailMismatch: ['x'] })).toBe('mismatch');
    expect(answerProblem({ EmailNotConfirmed: ['x'] })).toBe('unconfirmed');
    expect(answerProblem({ InvitationGone: ['x'] })).toBe('gone');
    expect(answerProblem({ AlreadyMember: ['x'] })).toBe('member');
    expect(answerProblem({ '': ['x'] })).toBeUndefined();
    expect(answerProblem(undefined)).toBeUndefined();
  });
});

describe('pendingPlannedInvites', () => {
  const plansFor = (
    vaultIds: string[],
    permission: 'View' | 'Edit' | 'Manage' = 'Edit',
  ): InvitationPlans =>
    new Map([
      [
        'i',
        invitationPlan(
          'bob@example.com',
          vaultIds.map((vaultId) => ({ vaultId, permission })),
          '2026-06-01T12:00:00Z',
        ),
      ],
    ]);

  const sent = (plannedVaultIds: string[]): SentFamilyInvitationResponse => ({
    id: 'i',
    familyId: FAMILY,
    acceptedUserId: BOB,
    acceptedAt: '2026-06-15T12:00:00Z',
    plannedVaults: plannedVaultIds.map((vaultId) => ({ vaultId, permission: 'Edit' })),
  });

  it('queues the planned vaults whose roster does not list the new member yet', () => {
    const { invites, unconfirmed } = pendingPlannedInvites(
      [sent(['a', 'B'])],
      [vault('a'), vault('b')],
      plansFor(['A', 'b']),
    );

    expect(unconfirmed).toEqual([]);

    expect(invites.map((i) => [i.userId, i.vault.id, i.permission])).toEqual([
      [BOB, 'a', 'Edit'],
      [BOB, 'b', 'Edit'],
    ]);
  });

  it('skips vaults already listing them, unknown vaults and vaults this device cannot manage', () => {
    const listed = vault('a', {
      roster: [
        { userId: ME, permission: 'manage', fingerprint: 'f' },
        { userId: BOB.toUpperCase(), permission: 'edit', fingerprint: 'g' },
      ],
    });
    const invites = pendingPlannedInvites(
      [sent(['a', 'b', 'c', 'd', 'missing'])],
      [
        listed,
        vault('b', { permission: 'Edit' }),
        vault('c', { problem: 'rollback' }),
        vault('d', { rotationPending: true }),
      ],
      plansFor(['a', 'b', 'c', 'd', 'missing']),
    );

    expect(invites).toEqual({ invites: [], unconfirmed: [] });
  });

  it('never offers a personal or shared vault, or one of another family, whatever the server lists', () => {
    const invites = pendingPlannedInvites(
      [sent(['a', 'b', 'c'])],
      [
        vault('a', { type: 'Personal', ownerFamilyId: null }),
        vault('b', { type: 'Shared', ownerFamilyId: null }),
        vault('c', { ownerFamilyId: ME }),
      ],
      plansFor(['a', 'b', 'c']),
    );

    expect(invites).toEqual({ invites: [], unconfirmed: [] });
  });

  it("doesn't offer a planned permission that differs from the saved plan", () => {
    const { invites, unconfirmed } = pendingPlannedInvites(
      [
        {
          ...sent([]),
          plannedVaults: [
            { vaultId: 'a', permission: 'Manage' },
            { vaultId: 'b', permission: 'View' },
          ],
        },
      ],
      [vault('a'), vault('b')],
      plansFor(['a', 'b'], 'View'),
    );

    expect(invites.map((i) => [i.vault.id, i.permission])).toEqual([['b', 'View']]);
    expect(unconfirmed).toMatchObject([{ userId: BOB, invitationId: 'i', familyId: FAMILY }]);
  });

  it('ignores a vault the server added, and reports one it left out', () => {
    const vaults = [vault('a'), vault('b')];

    expect(pendingPlannedInvites([sent(['a', 'b'])], vaults, plansFor(['a']))).toMatchObject({
      invites: [{ vault: { id: 'a' } }],
      unconfirmed: [],
    });
    expect(pendingPlannedInvites([sent(['a'])], vaults, plansFor(['a', 'b']))).toMatchObject({
      invites: [{ vault: { id: 'a' } }],
      unconfirmed: [{ invitationId: 'i' }],
    });
  });

  it('offers nothing without a saved plan, until the user dismisses it', () => {
    const vaults = [vault('a')];

    expect(pendingPlannedInvites([sent(['a'])], vaults, new Map())).toMatchObject({
      invites: [],
      unconfirmed: [{ invitationId: 'i' }],
    });
    expect(pendingPlannedInvites([sent(['a'])], vaults, plansFor([]))).toEqual({
      invites: [],
      unconfirmed: [],
    });
  });

  it('keeps only the vaults planned for the email the person has', () => {
    const { invites } = pendingPlannedInvites([sent(['a'])], [vault('a')], plansFor(['a']));

    expect(invitesFor(invites, ' Bob@Example.com ')).toEqual(invites);
    expect(invitesFor(invites, 'mallory@example.com')).toEqual([]);
    expect(invitesFor(invites, null)).toEqual([]);
  });

  it('asks once per person, with each vault once', () => {
    const invites = pendingPlannedInvites(
      [sent(['a']), sent(['a', 'b']), { ...sent(['a']), acceptedUserId: ME.replace('b', 'c') }],
      [vault('a'), vault('b')],
      plansFor(['a', 'b']),
    );

    expect(groupPlannedInvites(invites).map((g) => g.invites.map((i) => i.vault.id))).toEqual([
      ['a', 'b'],
      ['a'],
    ]);
  });
});

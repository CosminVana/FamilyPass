import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { aadVaultRoster, decryptJson, fromBase64, keyRing, type VaultRoster } from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import { TEST_OTHER_USER_ID, TEST_USER_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import {
  accessChangeProblem,
  buildAccessChange,
  isEnduringManager,
  isOnlyManager,
  needsSecondManager,
  secondManagerCandidate,
} from '../access';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const THIRD = '33333333-4444-4555-8666-777777777777';
const now = new Date('2026-12-23T10:00:00.000Z');
const member = (userId: string, permission: 'View' | 'Edit' | 'Manage', extra = {}) => ({
  userId,
  permission,
  status: 'Active' as const,
  expiresAt: null as string | null,
  ...extra,
});
const roster = [
  { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: 'fp-me' },
  { userId: TEST_OTHER_USER_ID, permission: 'edit' as const, fingerprint: 'fp-ana' },
];

describe('needsSecondManager (nudge)', () => {
  it('nudges when others share the vault with a single enduring manager', () => {
    expect(needsSecondManager([member(TEST_USER_ID, 'Manage')], now)).toBe(false);
    expect(
      needsSecondManager([member(TEST_USER_ID, 'Manage'), member(TEST_OTHER_USER_ID, 'Edit')], now),
    ).toBe(true);
    expect(
      needsSecondManager(
        [member(TEST_USER_ID, 'Manage'), member(TEST_OTHER_USER_ID, 'Manage')],
        now,
      ),
    ).toBe(false);
  });

  it('ignores expired people and does not count expiring or keyless managers', () => {
    const expired = member(TEST_OTHER_USER_ID, 'Edit', { expiresAt: '2026-12-01T00:00:00.000Z' });
    expect(needsSecondManager([member(TEST_USER_ID, 'Manage'), expired], now)).toBe(false);
    const expiring = member(TEST_OTHER_USER_ID, 'Manage', {
      expiresAt: '2027-01-01T00:00:00.000Z',
    });
    expect(isEnduringManager(expiring)).toBe(false);
    expect(needsSecondManager([member(TEST_USER_ID, 'Manage'), expiring], now)).toBe(true);
    expect(isEnduringManager(member(THIRD, 'Manage', { status: 'PendingKey' }))).toBe(false);
  });
});

describe('accessChangeProblem', () => {
  const members = [member(TEST_USER_ID, 'Manage'), member(TEST_OTHER_USER_ID, 'Edit')];

  it('stops the last manager from stepping down or expiring while others remain', () => {
    expect(accessChangeProblem(members, roster, TEST_USER_ID, 'Edit', null, now)).toBe(
      'lastManager',
    );
    expect(
      accessChangeProblem(members, roster, TEST_USER_ID, 'Manage', '2027-01-01T00:00:00.000Z', now),
    ).toBe('lastManager');
    expect(accessChangeProblem(members, roster, TEST_USER_ID, 'Manage', null, now)).toBeUndefined();
    expect(
      accessChangeProblem([members[0]], roster, TEST_USER_ID, 'Edit', null, now),
    ).toBeUndefined();
    const twoManagers = [members[0], member(TEST_OTHER_USER_ID, 'Manage')];
    expect(
      accessChangeProblem(twoManagers, roster, TEST_USER_ID, 'View', null, now),
    ).toBeUndefined();
  });

  it('allows any change to other members and refuses people missing from the roster', () => {
    expect(
      accessChangeProblem(members, roster, TEST_OTHER_USER_ID, 'View', null, now),
    ).toBeUndefined();
    expect(accessChangeProblem(members, roster, THIRD, 'View', null, now)).toBe('notInRoster');
  });
});

describe('buildAccessChange', () => {
  it('changes the permission and access end in the roster and encrypts it as the next version', () => {
    const gone = { userId: THIRD, keyVersion: 1 };
    const signed = [{ ...roster[0], fingerprint: ownFingerprint() }, roster[1]];
    const { vault, vaultKey } = makeTestVault({ rosterVersion: 2, roster: signed });
    const target = {
      id: vault.id,
      currentKeyVersion: 1,
      rosterVersion: 2,
      roster: signed,
      removed: [gone],
      history: undefined,
    };

    const built = buildAccessChange(
      target,
      TEST_OTHER_USER_ID.toUpperCase(),
      'View',
      '2027-01-01T00:00:00.000Z',
    );

    const expected = [
      signed[0],
      { ...roster[1], permission: 'view', expiresAt: '2027-01-01T00:00:00.000Z' },
    ];
    expect(built.roster).toEqual(expected);
    expect(built.request).toMatchObject({
      vaultId: vault.id,
      permission: 'View',
      expiresAt: '2027-01-01T00:00:00.000Z',
      rosterVersion: 3,
    });
    expect(
      decryptJson<VaultRoster>(
        vaultKey,
        fromBase64(built.request.encryptedRoster),
        aadVaultRoster(vault.id, 1, 3),
      ),
    ).toMatchObject({ members: expected, removed: [gone], proof: { by: TEST_USER_ID } });

    const unlimited = buildAccessChange(
      { ...target, roster: built.roster },
      TEST_OTHER_USER_ID,
      'View',
      null,
    );
    expect(unlimited.roster[1]).toEqual({ ...roster[1], permission: 'view' });
  });
});

describe('family vaults keep a manager', () => {
  it('nudges a lone manager of a family vault, not of a shared one', () => {
    const alone = [member(TEST_USER_ID, 'Manage')];
    expect(needsSecondManager(alone, now)).toBe(false);
    expect(needsSecondManager(alone, now, true)).toBe(true);
    expect(
      needsSecondManager([member(TEST_USER_ID, 'Manage'), member(THIRD, 'Manage')], now, true),
    ).toBe(false);
  });

  it('offers the first current key holder who is not a manager as the one-tap fix', () => {
    const invited = member(TEST_OTHER_USER_ID, 'Edit', { status: 'Invited' });
    const expiring = member(THIRD, 'View', { expiresAt: '2027-01-01T00:00:00.000Z' });
    const ana = member(TEST_OTHER_USER_ID, 'Edit');
    expect(secondManagerCandidate([member(TEST_USER_ID, 'Manage'), invited, expiring], now)).toBe(
      undefined,
    );
    expect(secondManagerCandidate([member(TEST_USER_ID, 'Manage'), ana], now)).toBe(ana);
  });

  it('tells whether the user is the only enduring manager', () => {
    const members = [member(TEST_USER_ID, 'Manage'), member(TEST_OTHER_USER_ID, 'Edit')];
    expect(isOnlyManager(members, TEST_USER_ID, now)).toBe(true);
    expect(isOnlyManager(members, TEST_OTHER_USER_ID, now)).toBe(false);
    expect(
      isOnlyManager([...members, member(THIRD, 'Manage')], TEST_USER_ID.toUpperCase(), now),
    ).toBe(false);
  });

  it('refuses the last manager stepping down even when alone in a family vault', () => {
    const alone = [member(TEST_USER_ID, 'Manage')];
    const mine = [roster[0]];
    expect(accessChangeProblem(alone, mine, TEST_USER_ID, 'Edit', null, now)).toBeUndefined();
    expect(accessChangeProblem(alone, mine, TEST_USER_ID, 'Edit', null, now, true)).toBe(
      'lastManager',
    );
  });
});

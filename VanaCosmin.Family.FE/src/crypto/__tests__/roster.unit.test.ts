import { beforeAll, describe, expect, it } from 'vitest';

import {
  makeTestAccount,
  rosterSignerOf,
  TEST_OTHER_USER_ID,
  TEST_VAULT_ID,
  type TestAccount,
} from '~/test/crypto';
import { fingerprintOf } from '~/test/grants';

import {
  type AcceptedRoster,
  checkRoster,
  initSodium,
  managersOf,
  MAX_ROSTER_STEPS,
  type RosterHistory,
  type RosterPlace,
  signRoster,
  type VaultRoster,
} from '..';

const CAROL_ID = 'cccccccc-0000-4000-8000-000000000003';
const MALLORY_ID = 'dddddddd-0000-4000-8000-000000000004';

const alice = () => makeTestAccount();
const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const carol = () => makeTestAccount('carol', CAROL_ID);
const mallory = () => makeTestAccount('mallory', MALLORY_ID);

type Members = VaultRoster['members'];
const entry = (account: TestAccount, permission: Members[number]['permission'] = 'manage') => ({
  userId: account.userId,
  permission,
  fingerprint: fingerprintOf(account),
});

const at = (rosterVersion: number, keyVersion = 1): RosterPlace => ({
  vaultId: TEST_VAULT_ID,
  keyVersion,
  rosterVersion,
});

const write = (
  rosterVersion: number,
  members: Members,
  signer: TestAccount,
  before?: RosterHistory,
) => {
  const { document, history } = signRoster(
    at(rosterVersion),
    members,
    [],
    rosterSignerOf(signer),
    before,
  );
  const accepted: AcceptedRoster = {
    rosterVersion,
    rosterHash: history.previous,
    managers: managersOf(members),
  };
  return { document, history, accepted, place: at(rosterVersion) };
};

const reasonOf = (check: ReturnType<typeof checkRoster>) =>
  check.status === 'refused' ? check.reason : check.status;

beforeAll(() => initSodium());

describe('a signed member list', () => {
  it('is accepted from a manager of the list the device accepted before', () => {
    const first = write(1, [entry(alice()), entry(bob(), 'view')], alice());
    const next = write(2, [entry(alice())], alice(), first.history);

    expect(checkRoster(next.place, next.document, first.accepted)).toMatchObject({
      status: 'signed',
      history: next.history,
      managers: next.accepted.managers,
    });
  });

  it('is refused when a member who may only view wrote it', () => {
    const first = write(1, [entry(alice()), entry(bob(), 'view')], alice());
    const members = [entry(alice()), entry(bob()), entry(mallory(), 'edit')];
    const forged = write(2, members, bob(), first.history);

    expect(reasonOf(checkRoster(forged.place, forged.document, first.accepted))).toBe(
      'unknownSigner',
    );
  });

  it('is refused when the signer borrows the name of a manager', () => {
    const first = write(1, [entry(alice())], alice());
    const impostor = makeTestAccount('mallory');
    const forged = write(2, [entry(alice())], impostor, first.history);

    expect(reasonOf(checkRoster(forged.place, forged.document, first.accepted))).toBe(
      'unknownSigner',
    );
  });

  it('is refused after any change to its content, version or vault', () => {
    const first = write(1, [entry(alice()), entry(bob(), 'view')], alice());
    const next = write(2, [entry(alice()), entry(bob(), 'view')], alice(), first.history);
    const { document, place } = next;
    const [self, other] = document.members;
    const changed: [RosterPlace, VaultRoster][] = [
      [place, { ...document, members: [self, { ...other, permission: 'edit' }] }],
      [place, { ...document, members: [self, { ...other, expiresAt: '2030-01-01T00:00:00Z' }] }],
      [place, { ...document, members: [...document.members, entry(mallory(), 'view')] }],
      [place, { ...document, removed: [{ userId: MALLORY_ID, keyVersion: 1 }] }],
      [at(3), document],
      [at(2, 2), document],
      [{ ...place, vaultId: CAROL_ID }, document],
    ];

    for (const [where, content] of changed)
      expect(reasonOf(checkRoster(where, content, first.accepted))).toBe('badSignature');
  });

  it('is refused when it does not follow the list the device accepted', () => {
    const first = write(1, [entry(alice())], alice());
    const other = write(1, [entry(alice()), entry(bob(), 'view')], alice());
    const next = write(2, [entry(alice())], alice(), other.history);

    expect(reasonOf(checkRoster(next.place, next.document, first.accepted))).toBe('forked');
    expect(reasonOf(checkRoster(other.place, other.document, first.accepted))).toBe('forked');
    expect(reasonOf(checkRoster(first.place, first.document, first.accepted))).toBe('signed');
  });

  it('can never be unsigned, not even the first one a device sees', () => {
    const first = write(1, [entry(alice())], alice());
    const unsigned = { members: [entry(alice()), entry(mallory())] };

    expect(reasonOf(checkRoster(at(2), unsigned, first.accepted))).toBe('unsigned');
    expect(checkRoster(at(2), unsigned)).toEqual({ status: 'refused', reason: 'unsigned' });
  });
});

describe('a device that was away while the managers changed', () => {
  const changes = () => {
    const first = write(1, [entry(alice())], alice());
    const promoted = write(2, [entry(alice()), entry(bob())], alice(), first.history);
    const handedOver = write(3, [entry(bob()), entry(carol())], bob(), promoted.history);
    const latest = write(
      4,
      [entry(bob()), entry(carol()), entry(alice(), 'view')],
      carol(),
      handedOver.history,
    );
    return { first, promoted, handedOver, latest };
  };

  it('follows the signed changes to a manager it never saw', () => {
    const { first, latest } = changes();

    expect(checkRoster(latest.place, latest.document, first.accepted)).toMatchObject({
      status: 'signed',
      managers: latest.accepted.managers,
    });
  });

  it('refuses the list when a step is missing or was written by someone else', () => {
    const { first, latest } = changes();
    const proof = latest.document.proof!;
    const without = { ...proof, steps: proof.steps.filter((step) => step.rosterVersion !== 2) };
    const [one, two, ...rest] = proof.steps;
    const altered = {
      ...proof,
      steps: [
        one,
        { ...two, managers: { ...two.managers, [MALLORY_ID]: fingerprintOf(mallory()) } },
        ...rest,
      ],
    };

    const check = (steps: typeof proof) =>
      reasonOf(checkRoster(latest.place, { ...latest.document, proof: steps }, first.accepted));
    expect(check(without)).toBe('unknownSigner');
    expect(check(altered)).toBe('badSignature');
  });

  it('refuses a manager who was removed in the meantime', () => {
    const { handedOver } = changes();
    const forged = write(4, [entry(alice()), entry(mallory())], alice(), handedOver.history);

    expect(reasonOf(checkRoster(forged.place, forged.document, handedOver.accepted))).toBe(
      'unknownSigner',
    );
  });

  it('accepts new keys of a manager when the old keys signed them', () => {
    const first = write(1, [entry(alice())], alice());
    const renewed = makeTestAccount('alice-new');
    const rotated = write(2, [entry(renewed)], alice(), first.history);
    const later = write(3, [entry(renewed)], renewed, rotated.history);

    expect(checkRoster(rotated.place, rotated.document, first.accepted).status).toBe('signed');
    expect(checkRoster(later.place, later.document, first.accepted).status).toBe('signed');
    expect(checkRoster(rotated.place, rotated.document).status).toBe('signed');
    expect(checkRoster(later.place, later.document).status).toBe('signed');
  });

  it('opens after more changes than are kept when a manager it knows made them, and not when nobody it knows is left', () => {
    const first = write(1, [entry(alice())], alice());
    const toggle = (from: typeof first, signer: () => TestAccount, other: () => TestAccount) => {
      let current = from;
      for (let count = 0; count <= MAX_ROSTER_STEPS + 5; count++) {
        const members = count % 2 ? [entry(signer())] : [entry(signer()), entry(other())];
        const version = current.place.rosterVersion + 1;
        current = write(version, members, signer(), current.history);
      }
      return current;
    };

    const sameManager = toggle(first, alice, bob);
    expect(checkRoster(sameManager.place, sameManager.document, first.accepted).status).toBe(
      'signed',
    );

    const handedOver = write(2, [entry(bob())], alice(), first.history);
    const newManagers = toggle(handedOver, bob, carol);
    expect(reasonOf(checkRoster(newManagers.place, newManagers.document, first.accepted))).toBe(
      'unknownSigner',
    );
  });

  it('adds a step only when the managers change, and keeps the latest ones', () => {
    let current = write(1, [entry(alice())], alice());
    for (let version = 2; version <= 5; version++)
      current = write(version, [entry(alice()), entry(bob(), 'view')], alice(), current.history);
    expect(current.history.steps).toHaveLength(1);

    for (let version = 6; version <= 6 + MAX_ROSTER_STEPS + 5; version++) {
      const members = version % 2 ? [entry(alice())] : [entry(alice()), entry(bob())];
      current = write(version, members, alice(), current.history);
    }
    expect(current.history.steps).toHaveLength(MAX_ROSTER_STEPS);
    expect(checkRoster(current.place, current.document).status).toBe('signed');
  });
});

describe('a device that sees the vault for the first time', () => {
  it('needs a signature by a manager the list names itself', () => {
    const own = write(1, [entry(alice())], alice());
    const stranger = write(1, [entry(alice())], mallory());

    expect(reasonOf(checkRoster(own.place, own.document))).toBe('signed');
    expect(reasonOf(checkRoster(stranger.place, stranger.document))).toBe('unknownSigner');
  });
});

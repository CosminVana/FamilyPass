import { describe, expect, it } from 'vitest';

import type { KnownVault, PinnedContact } from '~/crypto';

import type { ContactsData } from '../contactsDocument';
import { latestForgotten, MAX_FORGOTTEN, mergeContacts, settleEmails } from '../mergeContacts';

const ANA = '7a7a7a7a-0000-4000-8000-000000000001';
const BOB = '7a7a7a7a-0000-4000-8000-000000000002';
const VAULT = '00112233-4455-6677-8899-aabbccddeeff';
const day = (n: number) => `2026-12-0${n}T10:00:00.000Z`;

const pin = (trust: PinnedContact['trust'], at: number, email?: string): PinnedContact => ({
  fingerprint: '50391 17264 88015 42937 06158 73420 29846 61573',
  trust,
  pinnedAt: day(at),
  ...(trust === 'verified' ? { verifiedAt: day(at) } : {}),
  ...(email ? { email } : {}),
});
const vault = (keyVersion: number, rosterVersion: number): KnownVault => ({
  keyVersion,
  rosterVersion,
  keyHash: 'ab'.repeat(32),
  managers: {},
  rosterHash: 'cd'.repeat(32),
});
const data = (overrides: Partial<ContactsData> = {}): ContactsData => ({
  contacts: new Map(),
  vaults: new Map(),
  items: new Map(),
  forgotten: new Map(),
  plans: new Map(),
  version: 1,
  ...overrides,
});
const withPin = (value: PinnedContact) => data({ contacts: new Map([[ANA, value]]) });
const mergedPin = (mine: ContactsData, theirs: ContactsData) =>
  mergeContacts(mine, theirs).data.contacts.get(ANA);

describe('mergeContacts', () => {
  it('keeps invitation plans of both sides, and the latest version of each', () => {
    const plan = (at: number, vaults: Record<string, 'View' | 'Manage'>) => ({
      email: 'bob@example.com',
      vaults,
      savedAt: day(at),
    });
    const mine = data({
      plans: new Map([
        ['a', plan(2, {})],
        ['b', plan(1, { v: 'View' })],
      ]),
    });
    const theirs = data({ plans: new Map([['a', plan(1, { v: 'Manage' })]]) });

    const merged = mergeContacts(mine, theirs);

    expect(merged.data.plans.get('a')?.vaults).toEqual({});
    expect(merged.data.plans.get('b')?.vaults).toEqual({ v: 'View' });
    expect(merged.addsToTheirs).toBe(true);
    expect(mergeContacts(theirs, mine).addsToTheirs).toBe(false);
  });

  it('keeps the highest item version seen, unless an older one was accepted since', () => {
    const mine = data({
      items: new Map([
        ['seen', { revision: 6 }],
        ['accepted', { revision: 3, accepted: 1 }],
      ]),
    });
    const theirs = data({
      items: new Map([
        ['seen', { revision: 5 }],
        ['accepted', { revision: 7 }],
      ]),
    });

    const merged = mergeContacts(mine, theirs);

    expect(merged.data.items).toEqual(mine.items);
    expect(merged.addsToTheirs).toBe(true);
    expect(mergeContacts(theirs, mine)).toMatchObject({
      data: { items: mine.items },
      addsToTheirs: false,
    });
  });

  it('keeps the people only one side knows', () => {
    const mine = data({ contacts: new Map([[ANA, pin('verified', 1)]]), version: 2 });
    const theirs = data({ contacts: new Map([[BOB, pin('tofu', 1)]]), version: 5 });

    const merged = mergeContacts(mine, theirs);

    expect([...merged.data.contacts.keys()].sort()).toEqual([ANA, BOB]);
    expect(merged.data.version).toBe(5);
    expect(merged.addsToTheirs).toBe(true);
  });

  it('has nothing to add when the other side already knows everything', () => {
    const contacts = new Map([[ANA, pin('verified', 1, 'ana@example.com')]]);
    const theirs = new Map([[ANA, { email: 'ana@example.com', ...pin('verified', 1) }]]);

    expect(mergeContacts(data({ contacts }), data({ contacts: theirs })).addsToTheirs).toBe(false);
  });

  it.each(['verified', 'rejected'] as const)('keeps a %s pin over a first-use one', (trust) => {
    const decided = pin(trust, 1);

    expect(mergedPin(withPin(decided), withPin(pin('tofu', 5)))).toEqual(decided);
    expect(mergedPin(withPin(pin('tofu', 5)), withPin(decided))).toEqual(decided);
  });

  it('takes the latest of two decisions', () => {
    const later = pin('rejected', 4);

    expect(mergedPin(withPin(pin('verified', 2)), withPin(later))).toEqual(later);
    expect(mergedPin(withPin(later), withPin(pin('verified', 2)))).toEqual(later);
  });

  it('forgets a removed person, unless they were pinned again later', () => {
    const removed = data({ forgotten: new Map([[ANA, day(3)]]) });

    expect(mergedPin(withPin(pin('verified', 2)), removed)).toBeUndefined();
    expect(mergedPin(withPin(pin('verified', 4)), removed)).toEqual(pin('verified', 4));
  });

  it('keeps the newest record of a vault', () => {
    const merge = (mine: KnownVault, theirs: KnownVault) =>
      mergeContacts(
        data({ vaults: new Map([[VAULT, mine]]) }),
        data({ vaults: new Map([[VAULT, theirs]]) }),
      ).data.vaults.get(VAULT);

    expect(merge(vault(2, 1), vault(1, 9))).toEqual(vault(2, 1));
    expect(merge(vault(2, 1), vault(2, 3))).toEqual(vault(2, 3));
    const saved = { ...vault(2, 1), keyHash: 'cd'.repeat(32) };
    expect(merge(vault(2, 5), saved)).toEqual(saved);
  });
});

describe('settleEmails', () => {
  it('leaves an email with one account: a compared one, or else the one known longest', () => {
    const settle = (ana: PinnedContact, bob: PinnedContact) => {
      const settled = settleEmails(new Map([[ANA, ana]]).set(BOB, bob));
      return [ana, bob].map((_, i) => settled.get([ANA, BOB][i])?.email);
    };
    const email = 'ana@example.com';

    expect(settle(pin('tofu', 1, email), pin('verified', 2, 'ANA@example.com'))).toEqual([
      undefined,
      'ANA@example.com',
    ]);
    expect(settle(pin('tofu', 3, email), pin('tofu', 2, email))).toEqual([undefined, email]);
    expect(settle(pin('tofu', 1, email), pin('tofu', 2, email))).toEqual([email, undefined]);
  });

  it('keeps the released email as a label, and leaves rejected pins alone', () => {
    const email = 'ana@example.com';
    const settled = settleEmails(
      new Map([[ANA, pin('verified', 1, email)]]).set(BOB, pin('verified', 2, email)),
    );
    expect(settled.get(ANA)).toMatchObject({ formerEmail: email });

    const rejected = new Map([
      [ANA, pin('verified', 1, email)],
      [BOB, pin('rejected', 2, email)],
    ]);
    expect(settleEmails(rejected)).toEqual(rejected);
  });
});

describe('latestForgotten', () => {
  it('keeps the latest removal of a person and a limited number of people', () => {
    expect(latestForgotten(new Map([[ANA, day(1)]]), new Map([[ANA, day(2)]]))).toEqual(
      new Map([[ANA, day(2)]]),
    );
    const many = new Map(
      Array.from({ length: MAX_FORGOTTEN + 5 }, (_, i) => [`${i}`, new Date(i).toISOString()]),
    );
    const kept = latestForgotten(many);
    expect(kept.size).toBe(MAX_FORGOTTEN);
    expect(kept.has('0')).toBe(false);
  });
});

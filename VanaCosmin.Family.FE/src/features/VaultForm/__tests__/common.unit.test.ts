import { describe, expect, it } from 'vitest';

import { HUE_NAMES } from '~/theme';

import { peoplePickProblem, toDetails, VAULT_COLOURS, vaultFormSchema } from '../common';

const valid = { name: 'Streaming', hue: 'teal', icon: 'tv' } as const;
const messages = (values: unknown) =>
  vaultFormSchema.safeParse(values).error?.issues.map((issue) => issue.message) ?? [];

describe('vaultFormSchema', () => {
  it('accepts a name, a known colour and a known icon', () => {
    expect(messages(valid)).toEqual([]);
  });

  it('needs a name that is not only spaces, of at most 100 characters', () => {
    expect(messages({ ...valid, name: '   ' })).toEqual(['vaultNameRequired']);
    expect(messages({ ...valid, name: 'x'.repeat(100) })).toEqual([]);
    expect(messages({ ...valid, name: 'x'.repeat(101) })).toEqual(['vaultNameTooLong']);
  });

  it('refuses colours and icons the app does not know', () => {
    expect(messages({ ...valid, hue: 'neon' })).toHaveLength(1);
    expect(messages({ ...valid, icon: 'rocket' })).toHaveLength(1);
  });

  it('trims the name it hands over', () => {
    expect(toDetails({ ...valid, name: '  Streaming  ' })).toEqual(valid);
  });
});

describe('VAULT_COLOURS', () => {
  it('offers every hue once, in a fixed order', () => {
    const hues = VAULT_COLOURS.map((colour) => colour.hue);
    expect(hues).toEqual([
      'deep',
      'rose',
      'ember',
      'slate',
      'teal',
      'green',
      'gold',
      'plum',
      'sky',
    ]);
    expect([...hues].sort()).toEqual([...HUE_NAMES].sort());
  });
});

describe('peoplePickProblem (people step)', () => {
  const person = (overrides = {}) => ({
    status: 'found' as const,
    person: {
      userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      email: 'ana@example.com',
      displayName: null,
      accountKeyVersion: 1,
      encPublicKey: new Uint8Array(32),
      sigPublicKey: new Uint8Array(32),
      fingerprint: 'fp',
      state: 'verifiedMatch' as const,
      isSelf: false,
      ...overrides,
    },
  });

  it('adds people whose fingerprint was compared, once', () => {
    expect(peoplePickProblem(person(), [])).toBeUndefined();
    expect(peoplePickProblem(person({ state: 'new' }), [])).toBe('notCompared');
    expect(peoplePickProblem(person({ state: 'match' }), [])).toBe('notCompared');
    expect(peoplePickProblem(person(), [{ userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }])).toBe(
      'duplicate',
    );
  });

  it('refuses unknown accounts, the user, and changed or rejected fingerprints', () => {
    expect(peoplePickProblem({ status: 'notFound' }, [])).toBe('notFound');
    expect(peoplePickProblem(person({ isSelf: true }), [])).toBe('self');
    expect(peoplePickProblem(person({ state: 'changed' }), [])).toBe('keyChanged');
    expect(peoplePickProblem(person({ state: 'rejected' }), [])).toBe('rejected');
  });
});

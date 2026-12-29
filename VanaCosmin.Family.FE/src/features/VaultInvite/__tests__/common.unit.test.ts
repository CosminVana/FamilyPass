import { describe, expect, it } from 'vitest';

import { TEST_OTHER_USER_ID, TEST_USER_ID } from '~/test/crypto';

import { inviteBlocker, inviteEmailSchema } from '../common';

const person = (overrides = {}) => ({
  userId: TEST_OTHER_USER_ID,
  state: 'verifiedMatch' as const,
  isSelf: false,
  ...overrides,
});

describe('inviteBlocker (states)', () => {
  it('lets only people through whose fingerprint was compared', () => {
    expect(inviteBlocker(person(), [{ userId: TEST_USER_ID }])).toBeUndefined();
    expect(inviteBlocker(person({ state: 'new' }), [])).toBe('notCompared');
    expect(inviteBlocker(person({ state: 'match' }), [])).toBe('notCompared');
  });

  it('blocks the user themselves, members, and changed or rejected fingerprints', () => {
    expect(inviteBlocker(person({ isSelf: true }), [])).toBe('self');
    expect(inviteBlocker(person(), [{ userId: TEST_OTHER_USER_ID.toUpperCase() }])).toBe(
      'alreadyMember',
    );
    expect(inviteBlocker(person({ state: 'changed' }), [])).toBe('keyChanged');
    expect(inviteBlocker(person({ state: 'rejected' }), [])).toBe('rejected');
  });

  it('needs a valid email', () => {
    expect(inviteEmailSchema.safeParse({ email: ' ana@example.com ' }).success).toBe(true);
    expect(inviteEmailSchema.safeParse({ email: '' }).error?.issues[0].message).toBe(
      'inviteEmailRequired',
    );
    expect(inviteEmailSchema.safeParse({ email: 'ana' }).error?.issues[0].message).toBe(
      'inviteEmailInvalid',
    );
  });
});

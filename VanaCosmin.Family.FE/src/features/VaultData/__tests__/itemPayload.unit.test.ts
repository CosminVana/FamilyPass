import { describe, expect, it } from 'vitest';

import { ITEM_TYPES, itemPayloadSchema } from '../itemPayload';

const login = { type: 'login', title: 'Netflix' } as const;

describe('itemPayloadSchema', () => {
  it('accepts the documented login payload', () => {
    const parsed = itemPayloadSchema.parse({
      type: 'login',
      title: 'Netflix',
      username: 'family@example.com',
      password: 'secret',
      urls: ['https://netflix.com'],
      notes: '…',
      customFields: [{ name: 'PIN', value: '1234', hidden: true }],
      totpSecret: null,
    });

    expect(parsed.customFields).toEqual([{ name: 'PIN', value: '1234', hidden: true }]);
  });

  it('fills the optional fields with empty values', () => {
    expect(
      itemPayloadSchema.parse({ ...login, customFields: [{ name: 'a', value: 'b' }] }),
    ).toEqual({
      type: 'login',
      title: 'Netflix',
      username: '',
      password: '',
      urls: [],
      notes: '',
      customFields: [{ name: 'a', value: 'b', hidden: false }],
      totpSecret: null,
    });
  });

  it.each(ITEM_TYPES)('accepts the %s type', (type) => {
    expect(itemPayloadSchema.safeParse({ ...login, type }).success).toBe(true);
  });

  it.each([
    ['a missing title', { type: 'login' }],
    ['an empty title', { ...login, title: '' }],
    ['an unknown type', { ...login, type: 'passkey' }],
    ['a missing type', { title: 'Netflix' }],
    ['urls that are not a list', { ...login, urls: 'https://netflix.com' }],
    ['a custom field without a name', { ...login, customFields: [{ value: 'x', hidden: false }] }],
    [
      'a hidden flag that is not a boolean',
      { ...login, customFields: [{ name: 'a', value: 'b', hidden: 'yes' }] },
    ],
    ['a TOTP secret that is not text', { ...login, totpSecret: 123 }],
    [
      'too many custom fields',
      {
        ...login,
        customFields: Array.from({ length: 51 }, () => ({ name: 'a', value: 'b', hidden: false })),
      },
    ],
    ['something that is not an object', 'login'],
    ['null', null],
  ])('rejects %s', (_, payload) => {
    expect(itemPayloadSchema.safeParse(payload).success).toBe(false);
  });

  it('drops fields it does not know', () => {
    expect(itemPayloadSchema.parse({ ...login, extra: 'x' })).not.toHaveProperty('extra');
  });
});

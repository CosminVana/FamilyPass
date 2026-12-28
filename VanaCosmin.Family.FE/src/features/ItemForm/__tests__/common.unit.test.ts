import { describe, expect, it } from 'vitest';

import {
  canReplaceFields,
  cardFieldTemplates,
  differingFields,
  emptyValues,
  itemFormSchema,
  type ItemFormValues,
  mergeValues,
  toPayload,
  valuesFromPayload,
} from '../common';

const labels = { holder: 'Cardholder name', number: 'Card number', expiry: 'Expiry', code: 'Code' };

const login = (overrides: Partial<ItemFormValues> = {}): ItemFormValues => ({
  ...emptyValues('vault-1'),
  title: 'Netflix',
  username: 'family@example.com',
  password: 'hunter2',
  urls: [{ value: 'netflix.com' }],
  ...overrides,
});

describe('toPayload', () => {
  it('drops blank website rows and custom fields without a value, and trims titles, labels and websites', () => {
    const payload = toPayload(
      login({
        title: '  Netflix  ',
        urls: [{ value: ' netflix.com ' }, { value: '' }, { value: '   ' }],
        customFields: [
          { name: ' PIN ', value: '1234', hidden: true },
          { name: '', value: '', hidden: false },
          { name: 'Label only', value: '', hidden: false },
        ],
      }),
    );

    expect(payload.title).toBe('Netflix');
    expect(payload.urls).toEqual(['netflix.com']);
    expect(payload.customFields).toEqual([{ name: 'PIN', value: '1234', hidden: true }]);
  });

  it('keeps a password exactly as typed', () => {
    expect(toPayload(login({ password: '  spaced  ' })).password).toBe('  spaced  ');
  });

  it('empties the login fields of a note or a card, so switching the type leaves nothing behind', () => {
    for (const type of ['note', 'card'] as const) {
      expect(toPayload(login({ type }))).toMatchObject({
        type,
        username: '',
        password: '',
        urls: [],
      });
    }
  });

  it('carries the authenticator key through', () => {
    expect(toPayload(login({ totpSecret: 'JBSWY3DP' })).totpSecret).toBe('JBSWY3DP');
  });
});

describe('valuesFromPayload', () => {
  it('shows one empty website row when the item has none', () => {
    const values = valuesFromPayload(toPayload(login({ urls: [] })), 'vault-1');

    expect(values.urls).toEqual([{ value: '' }]);
  });

  it('round-trips an item', () => {
    const original = login({
      urls: [{ value: 'a.example' }, { value: 'b.example' }],
      customFields: [{ name: 'PIN', value: '1234', hidden: true }],
      notes: 'Family plan',
    });

    expect(valuesFromPayload(toPayload(original), 'vault-1')).toEqual(original);
  });
});

describe('itemFormSchema', () => {
  it('needs a title that is not blank', () => {
    const result = itemFormSchema.safeParse(login({ title: '   ' }));

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['title'],
      message: 'itemTitleRequired',
    });
  });

  it('needs a label for a custom field that has a value', () => {
    const result = itemFormSchema.safeParse(
      login({ customFields: [{ name: ' ', value: 'x', hidden: false }] }),
    );

    expect(result.error?.issues[0]).toMatchObject({
      path: ['customFields', 0, 'name'],
      message: 'itemCustomFieldNameRequired',
    });
  });

  it('applies the limits of the payload schema', () => {
    expect(itemFormSchema.safeParse(login({ title: 'x'.repeat(201) })).success).toBe(false);
    expect(itemFormSchema.safeParse(login({ notes: 'x'.repeat(10_001) })).success).toBe(false);
    expect(
      itemFormSchema.safeParse(login({ urls: Array.from({ length: 21 }, () => ({ value: 'a' })) }))
        .success,
    ).toBe(false);
    expect(itemFormSchema.safeParse(login()).success).toBe(true);
  });
});

describe('card template', () => {
  const templates = cardFieldTemplates(labels);

  it('hides the number and the security code', () => {
    expect(templates.map(({ name, hidden }) => [name, hidden])).toEqual([
      ['Cardholder name', false],
      ['Card number', true],
      ['Expiry', false],
      ['Code', true],
    ]);
  });

  it('may replace rows the user has not typed into, and nothing else', () => {
    expect(canReplaceFields([], templates)).toBe(true);
    expect(canReplaceFields([{ name: '', value: '', hidden: false }], templates)).toBe(true);
    expect(canReplaceFields(templates, templates)).toBe(true);
    expect(canReplaceFields([{ name: 'PIN', value: '', hidden: true }], templates)).toBe(false);
    expect(canReplaceFields([{ name: 'Expiry', value: '12/30', hidden: false }], templates)).toBe(
      false,
    );
  });
});

describe('conflicts', () => {
  const mine = login({ title: 'Mine', notes: 'my notes' });
  const theirs = login({ title: 'Theirs', notes: 'their notes', totpSecret: 'ABC' });

  it('lists only the fields that differ', () => {
    expect(differingFields(mine, theirs)).toEqual(['title', 'notes']);
    expect(differingFields(mine, { ...mine, vaultId: 'other', totpSecret: 'ABC' })).toEqual([]);
  });

  it('ignores differences that are not in the saved payload', () => {
    const blankRow = { ...mine, urls: [...mine.urls, { value: ' ' }] };

    expect(differingFields(mine, blankRow)).toEqual([]);
  });

  it('merges per field: the chosen ones from theirs, the rest from mine', () => {
    const merged = mergeValues(mine, theirs, new Set(['notes']));

    expect(merged).toMatchObject({ title: 'Mine', notes: 'their notes', vaultId: 'vault-1' });
  });

  it('always follows the server for the authenticator key', () => {
    expect(mergeValues(mine, theirs, new Set()).totpSecret).toBe('ABC');
  });

  it('takes lists and the type as a whole', () => {
    const other = login({
      type: 'note',
      urls: [{ value: 'x.example' }],
      customFields: [{ name: 'A', value: 'b', hidden: false }],
    });

    const merged = mergeValues(mine, other, new Set(['type', 'urls', 'customFields']));

    expect(merged.type).toBe('note');
    expect(merged.urls).toEqual([{ value: 'x.example' }]);
    expect(merged.customFields).toEqual([{ name: 'A', value: 'b', hidden: false }]);
  });
});

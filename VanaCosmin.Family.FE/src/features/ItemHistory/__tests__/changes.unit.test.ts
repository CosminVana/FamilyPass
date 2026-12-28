import { describe, expect, it } from 'vitest';

import translation from '~/locales/en/translation.json';

import { type Comparable, describeChanges, diffPayloads } from '../changes';
import { buildVersions } from '../versions';

const base: Comparable = {
  type: 'login',
  title: 'ING Bank',
  username: 'cosmin',
  password: 'secret',
  urls: ['ing.ro'],
  notes: '',
  customFields: [],
  totpSecret: null,
};

const translate = (key: string, values?: Record<string, string>) =>
  Object.entries(values ?? {}).reduce(
    (text, [name, value]) => text.replace(`{{${name}}}`, value),
    (translation as Record<string, string>)[key],
  );
const joinList = (items: string[]) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(items);
const summary = (next: Partial<Comparable>) =>
  describeChanges(diffPayloads(base, { ...base, ...next }), translate, joinList);

describe('diffPayloads', () => {
  it('finds nothing when two versions are the same', () => {
    expect(diffPayloads(base, { ...base, urls: [...base.urls] })).toEqual([]);
  });

  it.each([
    ['type', { type: 'note' as const }],
    ['title', { title: 'ING' }],
    ['username', { username: 'other' }],
    ['password', { password: 'new' }],
    ['notes', { notes: 'hello' }],
    ['totpSecret', { totpSecret: 'JBSWY3DPEHPK3PXP' }],
  ])('reports a changed %s', (field, change) => {
    expect(diffPayloads(base, { ...base, ...change })).toEqual([{ field, kind: 'changed' }]);
  });

  it('tells added, removed and changed websites apart', () => {
    expect(diffPayloads(base, { ...base, urls: ['ing.ro', 'ing.com'] })).toEqual([
      { field: 'urls', kind: 'added' },
    ]);
    expect(diffPayloads(base, { ...base, urls: [] })).toEqual([{ field: 'urls', kind: 'removed' }]);
    expect(diffPayloads(base, { ...base, urls: ['ing.com'] })).toEqual([
      { field: 'urls', kind: 'changed' },
    ]);
  });

  it('tells added, removed and changed custom fields apart, including the hidden flag', () => {
    const withPin = { ...base, customFields: [{ name: 'PIN', value: '1', hidden: true }] };

    expect(diffPayloads(base, withPin)).toEqual([{ field: 'customFields', kind: 'added' }]);
    expect(diffPayloads(withPin, base)).toEqual([{ field: 'customFields', kind: 'removed' }]);
    expect(
      diffPayloads(withPin, {
        ...base,
        customFields: [{ name: 'PIN', value: '2', hidden: true }],
      }),
    ).toEqual([{ field: 'customFields', kind: 'changed' }]);
    expect(
      diffPayloads(withPin, {
        ...base,
        customFields: [{ name: 'PIN', value: '1', hidden: false }],
      }),
    ).toEqual([{ field: 'customFields', kind: 'changed' }]);
  });

  it('lists several changes in the order of the form', () => {
    expect(
      diffPayloads(base, { ...base, notes: 'x', password: 'y', title: 'z' }).map((c) => c.field),
    ).toEqual(['title', 'password', 'notes']);
  });
});

describe('describeChanges', () => {
  it.each([
    ['Password changed', { password: 'new' }],
    ['Item type changed', { type: 'card' as const }],
    ['Title changed', { title: 'ING 2' }],
    ['Authenticator key changed', { totpSecret: 'JBSWY3DPEHPK3PXP' }],
    ['Website added', { urls: ['ing.ro', 'ing.com'] }],
    ['Website removed', { urls: [] }],
    ['Website changed', { urls: ['ing.com'] }],
    ['Username and password changed', { username: 'x', password: 'y' }],
    ['Username, password, and notes changed', { username: 'x', password: 'y', notes: 'z' }],
    ['Custom field added', { customFields: [{ name: 'PIN', value: '1', hidden: true }] }],
    ['Password changed, website added', { password: 'y', urls: ['ing.ro', 'x.ro'] }],
  ])('writes "%s"', (text, next) => {
    expect(summary(next)).toBe(text);
  });
});

describe('buildVersions', () => {
  it('puts the current version first and the earlier ones after it, newest first', () => {
    const payload = { ...base, customFields: [] };
    const versions = buildVersions(
      {
        status: 'ok',
        id: 'i',
        vaultId: 'v',
        folderId: null,
        revision: 3,
        rowVersion: 'r',
        isFavorite: false,
        updatedAt: '2026-03-01T10:00:00Z',
        updatedByUserId: 'me',
        deletedAt: null,
        payload,
        source: {} as never,
      },
      [
        { status: 'ok', revision: 1, createdAt: 'a', createdByUserId: 'x', payload },
        {
          status: 'failed',
          revision: 2,
          createdAt: 'b',
          createdByUserId: 'y',
          reason: 'decryption',
        },
      ],
    );

    expect(versions.map((v) => [v.revision, v.isCurrent, v.payload !== undefined])).toEqual([
      [3, true, true],
      [2, false, false],
      [1, false, true],
    ]);
    expect(versions[0]).toMatchObject({ at: '2026-03-01T10:00:00Z', by: 'me' });
    expect(versions[2]).toMatchObject({ at: 'a', by: 'x' });
  });
});

import { describe, expect, it } from 'vitest';

import { buildSearchIndex, byTitle, type ListedItem, queryTerms, searchIndex } from '../search';

const item = (id: string, payload: Partial<ListedItem['payload']>): ListedItem => ({
  id,
  vaultId: 'vault',
  folderId: null,
  isFavorite: false,
  payload: {
    type: 'login',
    title: id,
    username: '',
    password: '',
    urls: [],
    notes: '',
    ...payload,
  },
});

const ING = item('ing', {
  title: 'ING Bank',
  username: 'cosmin.vana',
  password: 'Kq7!mzR2#vLp9x',
  urls: ['homebank.ing.ro'],
  notes: 'Hardware token is in the desk drawer.',
});
const CAFE = item('cafe', { title: 'Café Central' });
const index = buildSearchIndex([ING, CAFE]);

const found = (query: string) => searchIndex(index, query).map((i) => i.id);

describe('item search', () => {
  it.each([
    ['title', 'bank'],
    ['username', 'cosmin.vana'],
    ['website', 'homebank'],
    ['notes', 'desk drawer'],
  ])('matches the %s', (_field, query) => {
    expect(found(query)).toEqual(['ing']);
  });

  it('is case-insensitive and ignores accents in both directions', () => {
    expect(found('BANK')).toEqual(['ing']);
    expect(found('cafe')).toEqual(['cafe']);
    expect(found('CAFÉ')).toEqual(['cafe']);
  });

  it('needs every word of the query, in any order and any field', () => {
    expect(found('ing token')).toEqual(['ing']);
    expect(found('token cafe')).toEqual([]);
  });

  it('never looks at passwords', () => {
    expect(found('Kq7')).toEqual([]);
  });

  it('returns everything for a blank query', () => {
    expect(queryTerms('   ')).toEqual([]);
    expect(found('  ')).toEqual(['ing', 'cafe']);
  });

  it('sorts by title, numbers by value', () => {
    const items = [item('a', { title: 'Item 10' }), item('b', { title: 'item 2' })];
    expect(items.toSorted(byTitle).map((i) => i.id)).toEqual(['b', 'a']);
  });
});

import { describe, expect, it } from 'vitest';

import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { FamilyResponse } from '~/store';

import {
  DEFAULT_FAMILY_VAULT,
  familyCards,
  familyNameProblem,
  groupFamilyVaults,
  vaultsOfFamily,
} from '../common';

const POPESCU = '11111111-2222-4333-8444-555555555555';
const IONESCU = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const UNKNOWN = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';

const family = (id: string, name: string): FamilyResponse => ({
  id,
  name,
  memberCount: 3,
  myRole: 'Admin',
  createdAt: '2026-01-01T00:00:00Z',
  rowVersion: 'AAAAAAAAB9E=',
});

const vault = (id: string, type: VaultSummary['type'], ownerFamilyId: string | null = null) =>
  ({ id, type, ownerFamilyId, ownerUserId: null }) as VaultSummary;

describe('familyNameProblem', () => {
  it('needs 1 to 100 characters once trimmed', () => {
    expect(familyNameProblem('Popescu family')).toBeUndefined();
    expect(familyNameProblem('   ')).toBe('required');
    expect(familyNameProblem('')).toBe('required');
    expect(familyNameProblem('x'.repeat(100))).toBeUndefined();
    expect(familyNameProblem(` ${'x'.repeat(100)} `)).toBeUndefined();
    expect(familyNameProblem('x'.repeat(101))).toBe('tooLong');
  });
});

describe('the default family vault', () => {
  it('is called "Family"', () => {
    expect(DEFAULT_FAMILY_VAULT.name).toBe('Family');
  });
});

describe('vaultsOfFamily', () => {
  it('keeps only family vaults of that family, whatever the ID case', () => {
    const vaults = [
      vault('a', 'Family', POPESCU.toUpperCase()),
      vault('b', 'Family', IONESCU),
      vault('c', 'Shared'),
    ];
    expect(vaultsOfFamily(vaults, POPESCU).map((v) => v.id)).toEqual(['a']);
  });
});

describe('familyCards', () => {
  it('counts the vaults the user is in and their items on this device', () => {
    const vaults = [
      vault('a', 'Family', POPESCU),
      vault('b', 'Family', POPESCU),
      vault('c', 'Shared'),
    ];
    const cards = familyCards(
      [family(POPESCU, 'Popescu'), family(IONESCU, 'Ionescu')],
      vaults,
      new Map([
        ['a', 4],
        ['c', 9],
      ]),
    );

    expect(cards.map((c) => [c.family.name, c.vaultCount, c.itemCount])).toEqual([
      ['Popescu', 2, 4],
      ['Ionescu', 0, 0],
    ]);
  });

  it('leaves the item count out until the items are counted', () => {
    expect(familyCards([family(POPESCU, 'Popescu')], [])[0].itemCount).toBeUndefined();
  });

  it('has no cards without families (empty state)', () => {
    expect(familyCards([], [vault('a', 'Family', POPESCU)])).toEqual([]);
  });
});

describe('groupFamilyVaults', () => {
  it('makes one named section per family and puts vaults of unknown families last', () => {
    const groups = groupFamilyVaults(
      [
        vault('a', 'Family', IONESCU),
        vault('b', 'Family', POPESCU),
        vault('c', 'Family', UNKNOWN),
        vault('d', 'Shared'),
      ],
      [
        family(POPESCU, 'Popescu'),
        family(IONESCU, 'Ionescu'),
        family(UNKNOWN.slice(0, 35) + '0', 'Empty'),
      ],
    );

    expect(groups.map((g) => [g.familyId, g.name, g.vaults.map((v) => v.id)])).toEqual([
      [POPESCU, 'Popescu', ['b']],
      [IONESCU, 'Ionescu', ['a']],
      [null, undefined, ['c']],
    ]);
  });

  it('has no sections without family vaults', () => {
    expect(groupFamilyVaults([vault('d', 'Shared')], [family(POPESCU, 'Popescu')])).toEqual([]);
  });
});

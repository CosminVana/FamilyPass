import { describe, expect, it } from 'vitest';

import { personalVaultState } from '../personalVault';

const ME = 'AAAAAAAA-0000-0000-0000-000000000001';
const personal = { id: 'p', type: 'Personal', ownerUserId: ME.toLowerCase() };
const shared = { id: 's', type: 'Shared', ownerUserId: ME.toLowerCase() };
const someoneElses = {
  id: 'o',
  type: 'Personal',
  ownerUserId: 'bbbbbbbb-0000-0000-0000-000000000002',
};

describe('personalVaultState', () => {
  it('is ok when the personal vault is listed and opened, whatever the case of the ids', () => {
    expect(personalVaultState([shared, personal], ME, ['s', 'p'])).toBe('ok');
  });

  it('is unreadable when the personal vault is listed but did not open (tampering)', () => {
    expect(personalVaultState([personal, shared], ME, ['s'])).toBe('unreadable');
  });

  it('is missing when no personal vault of this user is listed (withheld, or an unfinished account deletion)', () => {
    expect(personalVaultState([shared], ME, ['s'])).toBe('missing');
    expect(personalVaultState([someoneElses], ME, ['o'])).toBe('missing');
    expect(personalVaultState([], ME, [])).toBe('missing');
  });
});

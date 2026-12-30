import { describe, expect, it } from 'vitest';

import type { UserDeletionPreviewResponse } from '~/store/api';

import {
  deletionEffects,
  deletionFailure,
  deletionState,
  isGlobalAdministrator,
  lookupProblem,
  newFamilyOwners,
  personLabel,
  vaultInUseText,
} from '../common';

const bob = { userId: 'bob', name: 'Bob', email: 'bob@example.com' };
const cleo = { userId: 'cleo', name: null, email: 'cleo@example.com' };

const preview = (
  overrides: Partial<UserDeletionPreviewResponse> = {},
): UserDeletionPreviewResponse => ({
  userId: 'ana',
  name: 'Ana',
  email: 'ana@example.com',
  deletesPersonalVault: false,
  deletedVaultCount: 0,
  leftVaultCount: 0,
  deletedFamilies: [],
  leftFamilies: [],
  vaultsInUse: [],
  handOvers: [],
  ...overrides,
});

const family = { familyId: 'f1', name: 'Vana', candidates: [bob, cleo] };
const vaultInUse = {
  vaultId: 'v1',
  vaultType: 'Shared' as const,
  familyName: null,
  people: [bob, cleo],
};

describe('isGlobalAdministrator', () => {
  it('needs exactly that role', () => {
    expect(isGlobalAdministrator({ roles: ['User', 'GlobalAdministrator'] })).toBe(true);
    expect(isGlobalAdministrator({ roles: ['User', 'Administrator'] })).toBe(false);
    expect(isGlobalAdministrator(undefined)).toBe(false);
  });
});

describe('personLabel', () => {
  it('shows the name with the email, or whichever is known', () => {
    expect(personLabel(bob)).toBe('Bob (bob@example.com)');
    expect(personLabel(cleo)).toBe('cleo@example.com');
    expect(personLabel({ name: 'Dan', email: null })).toBe('Dan');
    expect(personLabel({ name: null, email: null })).toBe('');
  });
});

describe('deletionEffects', () => {
  it('always says that the account goes, and nothing about things that are not there', () => {
    expect(deletionEffects(preview())).toEqual([{ key: 'adminDeleteAccountData', values: {} }]);
  });

  it('names everything that is deleted or left', () => {
    const lines = deletionEffects(
      preview({
        deletesPersonalVault: true,
        deletedVaultCount: 2,
        leftVaultCount: 1,
        deletedFamilies: ['Just me'],
        leftFamilies: ['Vana', 'Cabin'],
      }),
    );

    expect(lines).toEqual([
      { key: 'adminDeletePersonalVault', values: {} },
      { key: 'adminDeleteVaults', values: { count: 2 } },
      { key: 'adminDeleteFamilies', values: { count: 1, names: 'Just me' } },
      { key: 'adminLeaveVaults', values: { count: 1 } },
      { key: 'adminLeaveFamilies', values: { count: 2, names: 'Vana, Cabin' } },
      { key: 'adminDeleteAccountData', values: {} },
    ]);
  });
});

describe('vaultInUseText', () => {
  it('says who has to leave, and names the family of a family vault', () => {
    const people = 'Bob (bob@example.com), cleo@example.com';

    expect(vaultInUseText(vaultInUse)).toEqual({
      key: 'adminSharedVaultInUse',
      values: { people },
    });
    expect(vaultInUseText({ ...vaultInUse, vaultType: 'Family', familyName: 'Vana' })).toEqual({
      key: 'adminFamilyVaultInUse',
      values: { family: 'Vana', people },
    });
  });
});

describe('newFamilyOwners', () => {
  it('needs a current candidate for every family', () => {
    const second = { ...family, familyId: 'f2', candidates: [cleo] };
    const both = preview({ handOvers: [family, second] });

    expect(newFamilyOwners(preview(), {})).toEqual([]);
    expect(newFamilyOwners(both, { f1: 'bob' })).toBeUndefined();
    expect(newFamilyOwners(both, { f1: 'bob', f2: 'bob' })).toBeUndefined();
    expect(newFamilyOwners(both, { f1: 'bob', f2: 'cleo' })).toEqual([
      { familyId: 'f1', newOwnerId: 'bob' },
      { familyId: 'f2', newOwnerId: 'cleo' },
    ]);
  });
});

describe('deletionState', () => {
  const ready = { preview: preview(), ownId: 'admin', chosen: {}, identityChecked: true };

  it('is ready only when nobody else is affected and everything is answered', () => {
    expect(deletionState(ready)).toBe('ready');
    expect(deletionState({ ...ready, identityChecked: false })).toBe('incomplete');
    expect(deletionState({ ...ready, preview: preview({ handOvers: [family] }) })).toBe(
      'incomplete',
    );
    expect(
      deletionState({
        ...ready,
        preview: preview({ handOvers: [family] }),
        chosen: { f1: 'bob' },
      }),
    ).toBe('ready');
    expect(deletionState({ ...ready, preview: preview({ vaultsInUse: [vaultInUse] }) })).toBe(
      'inUse',
    );
  });

  it('never offers the own account, also while it is not known which one that is', () => {
    expect(deletionState({ ...ready, ownId: 'ANA' })).toBe('ownAccount');
    expect(deletionState({ ...ready, ownId: undefined })).toBe('ownAccount');
  });
});

describe('failures', () => {
  it('explains a failed lookup', () => {
    expect(lookupProblem({ status: 400 })).toBe('invalid');
    expect(lookupProblem({ status: 404 })).toBe('notFound');
    expect(lookupProblem({ status: 429 })).toBe('tooMany');
    expect(lookupProblem({ status: 'FETCH_ERROR' })).toBe('failed');
    expect(lookupProblem(undefined)).toBe('failed');
  });

  it('asks to check the list again when something changed meanwhile', () => {
    expect(deletionFailure({ status: 409 })).toBe('changed');
    expect(deletionFailure({ status: 404 })).toBe('changed');
    expect(deletionFailure({ status: 403 })).toBe('failed');
    expect(deletionFailure({ status: 'FETCH_ERROR' })).toBe('failed');
  });
});

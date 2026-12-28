import { beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { makeSealedVault } from '~/test/grants';
import { makeTestVault } from '~/test/items';

import { openOwnVaults } from '../ownVaults';
import { UnlockError } from '../unlockError';

const SHARED = '99999999-8888-4777-8666-555555555555';
const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const open = (vaults: Parameters<typeof openOwnVaults>[0], kept: Uint8Array[] = []) =>
  openOwnVaults(vaults, TEST_USER_ID, makeTestAccount().accountKey, kept);

beforeEach(() => unlockTestKeyRing());

describe('openOwnVaults', () => {
  it("opens the user's own copies", () => {
    const personal = makeTestVault({ type: 'Personal' });
    const shared = makeTestVault({ id: SHARED });
    const kept: Uint8Array[] = [];

    const opened = open([personal.vault, shared.vault], kept);

    expect(opened.map((vault) => vault.vaultId)).toEqual([TEST_VAULT_ID, SHARED]);
    expect(opened[0].key).toEqual(personal.vaultKey);
    expect(kept).toHaveLength(2);
  });

  it('refuses a personal vault with a sealed key, which anyone can make from public data', () => {
    const { vault } = makeTestVault({ type: 'Personal' });
    const forged = makeSealedVault({ id: vault.id, granter: bob(), type: 'Personal' });

    expect(() => open([forged])).toThrow(new UnlockError('integrity'));
    expect(() => open([vault, forged])).toThrow(new UnlockError('integrity'));
  });

  it('skips a sealed key of another vault, even with a valid signature', () => {
    const { vault } = makeTestVault({ type: 'Personal' });
    const sealed = makeSealedVault({ id: SHARED, granter: bob() });

    expect(open([vault, sealed]).map((opened) => opened.vaultId)).toEqual([TEST_VAULT_ID]);
    expect(keyRing.hasVaultKey(SHARED, 1)).toBe(false);
  });

  it('tells a personal vault that is missing from one that was altered', () => {
    const { vault } = makeTestVault({ type: 'Personal' });

    expect(() => open([])).toThrow(new UnlockError('personalVaultMissing'));
    expect(() => open([{ ...vault, ownerUserId: TEST_OTHER_USER_ID }])).toThrow(
      new UnlockError('integrity'),
    );
    expect(() => open([{ ...vault, currentKeyVersion: 2 }])).toThrow(new UnlockError('integrity'));
  });
});

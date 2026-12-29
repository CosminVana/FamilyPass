import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { encryptNewItem } from '~/features/VaultData';
import { unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault, serverItem } from '~/test/items';

import { editBase } from '../editBase';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const setup = () => {
  const { vault: before } = makeTestVault();
  const item = serverItem(encryptNewItem(before, { type: 'note', title: 'Wifi' }).request);
  return { before, after: { ...before, currentKeyVersion: 2 }, item };
};

describe('editBase', () => {
  it('edits the opened item as it is while the vault key is unchanged', async () => {
    const { before, item } = setup();
    const load = vi.fn();

    expect(await editBase(before, item, load)).toEqual({ status: 'current', item });
    expect(load).not.toHaveBeenCalled();
  });

  it('edits the re-encrypted item when the vault key changed while the form was open', async () => {
    const { after, item } = setup();
    const latest = { ...item, itemKeyVaultKeyVersion: 2 };

    expect(await editBase(after, item, () => Promise.resolve(latest))).toEqual({
      status: 'current',
      item: latest,
    });
  });

  it('reports a change made by someone else in the meantime', async () => {
    const { after, item } = setup();
    const latest = { ...item, itemKeyVaultKeyVersion: 2, revision: 2 };

    expect(await editBase(after, item, () => Promise.resolve(latest))).toEqual({
      status: 'changed',
      item: latest,
    });
  });
});

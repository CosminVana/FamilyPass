import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { aadItem, aadItemKey, decrypt, decryptJson, fromBase64, keyRing, toHex } from '~/crypto';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault, serverItem } from '~/test/items';

import { encryptItemMove, encryptNewItem } from '../itemCrypto';
import { itemPayloadSchema } from '../itemPayload';

const TARGET_ID = 'abcdefab-cdef-4abc-8def-abcdefabcdef';
const payload = itemPayloadSchema.parse({ type: 'login', title: 'Netflix', password: 'pw' });

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('encryptItemMove', () => {
  it('re-keys the item for the target vault at its next revision', () => {
    const { vault: source, vaultKey: sourceKey } = makeTestVault({ type: 'Personal' });
    const { vault: target, vaultKey: targetKey } = makeTestVault({ id: TARGET_ID, keyVersion: 3 });
    const created = encryptNewItem(source, payload);
    const item = serverItem(created.request, { revision: 4 });
    const oldItemKey = decrypt(
      sourceKey,
      fromBase64(item.encryptedItemKey),
      aadItemKey(TEST_VAULT_ID, item.id, 1),
    );

    const move = encryptItemMove(item, payload, target, null);

    expect(move).toMatchObject({
      id: item.id,
      sourceVaultId: TEST_VAULT_ID,
      targetVaultId: TARGET_ID,
      folderId: null,
      revision: 4,
      itemKeyVaultKeyVersion: 3,
    });
    const newItemKey = decrypt(
      targetKey,
      fromBase64(move.encryptedItemKey),
      aadItemKey(TARGET_ID, item.id, 3),
    );
    expect(toHex(newItemKey)).not.toBe(toHex(oldItemKey));
    expect(() =>
      decrypt(sourceKey, fromBase64(move.encryptedItemKey), aadItemKey(TEST_VAULT_ID, item.id, 1)),
    ).toThrow();
    expect(decryptJson(newItemKey, fromBase64(move.encryptedPayload), aadItem(item.id, 5))).toEqual(
      payload,
    );
    expect(() =>
      decrypt(oldItemKey, fromBase64(move.encryptedPayload), aadItem(item.id, 5)),
    ).toThrow();
  });

  it('copies into a new, independent item', () => {
    const { vault: source } = makeTestVault({ type: 'Personal' });
    const { vault: target } = makeTestVault({ id: TARGET_ID });
    const original = encryptNewItem(source, payload);

    const copy = encryptNewItem(target, payload);

    expect(copy.id).not.toBe(original.id);
    expect(copy.request.vaultId).toBe(TARGET_ID);
  });
});

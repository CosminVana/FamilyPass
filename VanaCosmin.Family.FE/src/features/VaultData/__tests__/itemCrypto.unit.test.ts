import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import {
  aadItem,
  aadItemKey,
  CryptoError,
  decrypt,
  decryptJson,
  fromBase64,
  keyRing,
  toBase64,
} from '~/crypto';
import type { ItemRevisionResponse } from '~/store';
import { unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault, serverItem } from '~/test/items';

import {
  decryptItems,
  decryptRevisions,
  encryptItemEdit,
  encryptNewItem,
  ItemTooLargeError,
  MAX_ENCRYPTED_PAYLOAD_BYTES,
} from '../itemCrypto';
import { type ItemPayloadInput, itemPayloadSchema } from '../itemPayload';

const PAYLOAD: ItemPayloadInput = {
  type: 'login',
  title: 'Netflix',
  username: 'family@example.com',
  password: 'hunter2',
  urls: ['https://netflix.com'],
  customFields: [{ name: 'PIN', value: '1234', hidden: true }],
};

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const damage = (base64: string) => {
  const bytes = fromBase64(base64);
  bytes[bytes.length - 20] ^= 0xff;
  return toBase64(bytes);
};

describe('encryptNewItem', () => {
  it('builds a create request that opens with exactly the documented AADs', () => {
    const { vault, vaultKey } = makeTestVault();

    const { id, request } = encryptNewItem(vault, PAYLOAD);

    expect(request).toMatchObject({
      vaultId: vault.id,
      id,
      folderId: null,
      itemKeyVaultKeyVersion: 1,
    });
    const itemKey = decrypt(
      vaultKey,
      fromBase64(request.encryptedItemKey),
      aadItemKey(vault.id, id, 1),
    );
    expect(itemKey).toHaveLength(32);
    expect(decryptJson(itemKey, fromBase64(request.encryptedPayload), aadItem(id, 1))).toEqual(
      itemPayloadSchema.parse(PAYLOAD),
    );
  });

  it('generates a new id and a new item key every time', () => {
    const { vault } = makeTestVault();

    const first = encryptNewItem(vault, PAYLOAD);
    const second = encryptNewItem(vault, PAYLOAD);

    expect(first.id).not.toBe(second.id);
    expect(first.request.encryptedItemKey).not.toBe(second.request.encryptedItemKey);
  });

  it('pads the payload so its length hides the content', () => {
    const { vault } = makeTestVault();

    const short = encryptNewItem(vault, { ...PAYLOAD, password: 'a' }).request;
    const longer = encryptNewItem(vault, { ...PAYLOAD, password: 'a'.repeat(10) }).request;

    const length = (base64: string) => fromBase64(base64).length;
    expect(length(short.encryptedPayload)).toBe(length(longer.encryptedPayload));
    expect((length(short.encryptedPayload) - 41) % 256).toBe(0);
  });

  it('binds the item key to its vault and the payload to its item', () => {
    const { vault, vaultKey } = makeTestVault();
    const { id, request } = encryptNewItem(vault, PAYLOAD);

    const wrapped = fromBase64(request.encryptedItemKey);
    const itemKey = decrypt(vaultKey, wrapped, aadItemKey(vault.id, id, 1));

    expect(() =>
      decrypt(vaultKey, wrapped, aadItemKey('99999999-9999-4999-8999-999999999999', id, 1)),
    ).toThrow();
    expect(() => decrypt(vaultKey, wrapped, aadItemKey(vault.id, id, 2))).toThrow();
    expect(() => decrypt(itemKey, fromBase64(request.encryptedPayload), aadItem(id, 2))).toThrow();
  });

  it('wraps the item key under the vault key version the vault is at now', () => {
    const { vault, vaultKey } = makeTestVault({ keyVersion: 3 });

    const { id, request } = encryptNewItem(vault, PAYLOAD);

    expect(request.itemKeyVaultKeyVersion).toBe(3);
    expect(() =>
      decrypt(vaultKey, fromBase64(request.encryptedItemKey), aadItemKey(vault.id, id, 3)),
    ).not.toThrow();
  });

  it('refuses an invalid payload before encrypting anything', () => {
    const { vault } = makeTestVault();

    expect(() => encryptNewItem(vault, { ...PAYLOAD, title: '' })).toThrow(ZodError);
    expect(() => encryptNewItem(vault, { type: 'passkey' } as unknown as ItemPayloadInput)).toThrow(
      ZodError,
    );
  });

  it('refuses an item that would not fit the 64 KiB limit', () => {
    const { vault } = makeTestVault();
    const huge = Array.from({ length: 50 }, (_, i) => ({
      name: `field ${i}`,
      value: 'x'.repeat(2000),
      hidden: false,
    }));

    expect(() => encryptNewItem(vault, { ...PAYLOAD, customFields: huge })).toThrow(
      ItemTooLargeError,
    );
    expect(MAX_ENCRYPTED_PAYLOAD_BYTES).toBe(65536);
  });
});

describe('encryptItemEdit', () => {
  it('re-encrypts under the same item key for the next revision and carries the row version', () => {
    const { vault, vaultKey } = makeTestVault();
    const { id, request } = encryptNewItem(vault, PAYLOAD);
    const stored = serverItem(request, { rowVersion: btoa('00000007') });

    const edit = encryptItemEdit(vault, stored, { ...PAYLOAD, password: 'new-password' });

    expect(edit).toMatchObject({
      vaultId: vault.id,
      id,
      revision: 2,
      rowVersion: btoa('00000007'),
    });
    const itemKey = decrypt(
      vaultKey,
      fromBase64(request.encryptedItemKey),
      aadItemKey(vault.id, id, 1),
    );
    expect(decryptJson(itemKey, fromBase64(edit.encryptedPayload), aadItem(id, 2))).toMatchObject({
      password: 'new-password',
    });
    expect(() => decrypt(itemKey, fromBase64(edit.encryptedPayload), aadItem(id, 1))).toThrow();
  });

  it('keeps the item in its folder unless another folder (or none) is given', () => {
    const { vault } = makeTestVault();
    const { request } = encryptNewItem(vault, PAYLOAD, 'folder-a');
    expect(request.folderId).toBe('folder-a');
    const stored = serverItem(request, { folderId: 'folder-a' });

    expect(encryptItemEdit(vault, stored, PAYLOAD).folderId).toBe('folder-a');
    expect(encryptItemEdit(vault, stored, PAYLOAD, 'folder-b').folderId).toBe('folder-b');
    expect(encryptItemEdit(vault, stored, PAYLOAD, null).folderId).toBeNull();
  });

  it('counts revisions up from the stored one', () => {
    const { vault } = makeTestVault();
    const { request } = encryptNewItem(vault, PAYLOAD);

    const edit = encryptItemEdit(vault, serverItem(request, { revision: 11 }), PAYLOAD);

    expect(edit.revision).toBe(12);
  });

  it('refuses an invalid payload and an item whose vault key is not available', () => {
    const { vault } = makeTestVault();
    const { request } = encryptNewItem(vault, PAYLOAD);
    const stored = serverItem(request);

    expect(() => encryptItemEdit(vault, stored, { ...PAYLOAD, title: '' })).toThrow(ZodError);
    expect(() =>
      encryptItemEdit(vault, { ...stored, itemKeyVaultKeyVersion: 9 }, PAYLOAD),
    ).toThrow();
  });
});

describe('decryptRevisions', () => {
  const history = (
    vault: ReturnType<typeof makeTestVault>['vault'],
    payloads: ItemPayloadInput[],
  ) => {
    const created = encryptNewItem(vault, payloads[0]);
    let current = serverItem(created.request);
    const revisions: ItemRevisionResponse[] = [];
    for (const payload of payloads.slice(1)) {
      revisions.unshift({
        revision: current.revision,
        encryptedPayload: current.encryptedPayload,
        createdByUserId: current.updatedByUserId,
        createdAt: current.updatedAt,
      });
      const edit = encryptItemEdit(vault, current, payload);
      current = { ...current, encryptedPayload: edit.encryptedPayload, revision: edit.revision };
    }
    return { current, revisions };
  };

  it('opens each earlier version with its own revision number as the AAD', () => {
    const { vault } = makeTestVault();
    const { current, revisions } = history(vault, [
      { ...PAYLOAD, password: 'one' },
      { ...PAYLOAD, password: 'two' },
      { ...PAYLOAD, password: 'three' },
    ]);

    const result = decryptRevisions(vault, current, revisions);

    expect(result.map((r) => r.revision)).toEqual([2, 1]);
    expect(result.map((r) => r.status === 'ok' && r.payload.password)).toEqual(['two', 'one']);
    expect(result[0]).toMatchObject({
      createdAt: revisions[0].createdAt,
      createdByUserId: revisions[0].createdByUserId,
    });
  });

  it('marks a damaged version and still opens the others', () => {
    const { vault } = makeTestVault();
    const { current, revisions } = history(vault, [PAYLOAD, PAYLOAD, PAYLOAD]);
    revisions[0] = { ...revisions[0], encryptedPayload: damage(revisions[0].encryptedPayload) };

    const result = decryptRevisions(vault, current, revisions);

    expect(result[0]).toMatchObject({ status: 'failed', revision: 2, reason: 'decryption' });
    expect(result[1].status).toBe('ok');
  });

  it('refuses a version that was stored under another revision number', () => {
    const { vault } = makeTestVault();
    const { current, revisions } = history(vault, [PAYLOAD, PAYLOAD, PAYLOAD]);

    const result = decryptRevisions(vault, current, [{ ...revisions[0], revision: 7 }]);

    expect(result[0]).toMatchObject({ status: 'failed', reason: 'decryption' });
  });

  it('marks every version when the item key cannot be opened', () => {
    const { vault } = makeTestVault();
    const { current, revisions } = history(vault, [PAYLOAD, PAYLOAD, PAYLOAD]);

    const result = decryptRevisions(
      vault,
      { ...current, encryptedItemKey: damage(current.encryptedItemKey) },
      revisions,
    );

    expect(result.map((r) => r.status === 'failed' && r.reason)).toEqual(['key', 'key']);
  });

  it('reports a version that decrypts but is not a valid payload', () => {
    const { vault } = makeTestVault();
    const { current, revisions } = history(vault, [PAYLOAD, PAYLOAD]);
    const malformed = keyRing.encryptItem(current.id, 1, { type: 'login' });

    const [result] = decryptRevisions(vault, current, [
      { ...revisions[0], encryptedPayload: toBase64(malformed) },
    ]);

    expect(result).toMatchObject({ status: 'failed', reason: 'format' });
  });
});

describe('an item put back to an earlier vault key version', () => {
  const restored = () => {
    const before = makeTestVault().vault;
    const item = serverItem(encryptNewItem(before, PAYLOAD).request);
    const { vault } = makeTestVault({ keyVersion: 2 });
    return { vault, item };
  };

  it('is shown as damaged although the earlier key is still at hand', async () => {
    const { vault, item } = restored();
    expect(keyRing.hasVaultKey(vault.id, 1)).toBe(true);

    const [result] = await decryptItems(vault, [item]);

    expect(result).toMatchObject({ status: 'failed', reason: 'key' });
  });

  it('cannot be edited, even while its item key was in use', () => {
    const { vault, item } = restored();

    expect(() => encryptItemEdit(vault, item, { ...PAYLOAD, password: 'new' })).toThrow(
      CryptoError,
    );
  });

  it('has no readable history', () => {
    const { vault, item } = restored();
    const version = {
      revision: 1,
      encryptedPayload: item.encryptedPayload,
      createdByUserId: item.updatedByUserId,
      createdAt: item.updatedAt,
    };

    expect(decryptRevisions(vault, item, [version])[0]).toMatchObject({
      status: 'failed',
      reason: 'key',
    });
  });
});

describe('decryptItems', () => {
  it('decrypts what encryptNewItem and encryptItemEdit produced', async () => {
    const { vault } = makeTestVault();
    const created = encryptNewItem(vault, PAYLOAD);
    const first = serverItem(created.request);
    const edit = encryptItemEdit(vault, first, { ...PAYLOAD, title: 'Netflix (family)' });
    const edited = serverItem(created.request, {
      encryptedPayload: edit.encryptedPayload,
      revision: edit.revision,
      rowVersion: btoa('00000002'),
    });

    const [a, b] = await decryptItems(vault, [first, edited]);

    expect(a).toMatchObject({ status: 'ok', id: created.id, revision: 1, source: first });
    expect(a.status === 'ok' && a.payload.title).toBe('Netflix');
    expect(b.status === 'ok' && b.payload.title).toBe('Netflix (family)');
    expect(b).toMatchObject({ revision: 2, rowVersion: btoa('00000002') });
  });

  it('reports one damaged payload and still decrypts the others', async () => {
    const { vault } = makeTestVault();
    const good = serverItem(encryptNewItem(vault, PAYLOAD).request);
    const bad = serverItem(encryptNewItem(vault, { ...PAYLOAD, title: 'Bad' }).request);
    const alsoGood = serverItem(encryptNewItem(vault, { ...PAYLOAD, title: 'Also good' }).request);

    const result = await decryptItems(vault, [
      good,
      { ...bad, encryptedPayload: damage(bad.encryptedPayload) },
      alsoGood,
    ]);

    expect(result.map((r) => r.status)).toEqual(['ok', 'failed', 'ok']);
    expect(result[1]).toMatchObject({ id: bad.id, reason: 'decryption' });
  });

  it('reports a damaged item key', async () => {
    const { vault } = makeTestVault();
    const item = serverItem(encryptNewItem(vault, PAYLOAD).request);

    const [result] = await decryptItems(vault, [
      { ...item, encryptedItemKey: damage(item.encryptedItemKey) },
    ]);

    expect(result).toMatchObject({ status: 'failed', reason: 'key' });
  });

  it('reports a payload that was moved to another item', async () => {
    const { vault } = makeTestVault();
    const a = serverItem(encryptNewItem(vault, PAYLOAD).request);
    const b = serverItem(encryptNewItem(vault, { ...PAYLOAD, title: 'B' }).request);

    const [result] = await decryptItems(vault, [{ ...a, encryptedPayload: b.encryptedPayload }]);

    expect(result).toMatchObject({ status: 'failed', reason: 'decryption' });
  });

  it('reports a revision number the payload was not encrypted for', async () => {
    const { vault } = makeTestVault();
    const item = serverItem(encryptNewItem(vault, PAYLOAD).request);

    const [result] = await decryptItems(vault, [{ ...item, revision: 2 }]);

    expect(result).toMatchObject({ status: 'failed', reason: 'decryption' });
  });

  it('reports an item that is encrypted under a key version we do not have', async () => {
    const { vault } = makeTestVault();
    const item = serverItem(encryptNewItem(vault, PAYLOAD).request);

    const [result] = await decryptItems(vault, [{ ...item, itemKeyVaultKeyVersion: 2 }]);

    expect(result).toMatchObject({ status: 'failed', reason: 'key' });
  });

  it('reports a payload that decrypts but is not a valid item', async () => {
    const { vault } = makeTestVault();
    const item = serverItem(encryptNewItem(vault, PAYLOAD).request);
    const malformed = keyRing.encryptItem(item.id, 1, { type: 'login' });

    const [result] = await decryptItems(vault, [
      { ...item, encryptedPayload: toBase64(malformed) },
    ]);

    expect(result).toMatchObject({ status: 'failed', reason: 'format' });
  });

  it('reports a payload that is valid JSON but not an object', async () => {
    const { vault } = makeTestVault();
    const item = serverItem(encryptNewItem(vault, PAYLOAD).request);
    const text = keyRing.encryptItem(item.id, 1, 'not an object');

    const [result] = await decryptItems(vault, [{ ...item, encryptedPayload: toBase64(text) }]);

    expect(result).toMatchObject({ status: 'failed', reason: 'format' });
  });

  it('opens the member’s own copy of the vault key when the key ring does not have it yet', async () => {
    const { vault } = makeTestVault();
    const item = serverItem(encryptNewItem(vault, PAYLOAD).request);
    keyRing.lock();
    await unlockTestKeyRing();
    expect(keyRing.hasVaultKey(vault.id, 1)).toBe(false);

    const [result] = await decryptItems(vault, [item]);

    expect(result.status).toBe('ok');
    expect(keyRing.hasVaultKey(vault.id, 1)).toBe(true);
  });

  it('keeps the order of a large vault and decrypts all of it', async () => {
    const { vault } = makeTestVault();
    const items = Array.from({ length: 70 }, (_, i) =>
      serverItem(encryptNewItem(vault, { ...PAYLOAD, title: `Item ${i}` }).request),
    );

    const result = await decryptItems(vault, items);

    expect(result.map((r) => r.status === 'ok' && r.payload.title)).toEqual(
      items.map((_, i) => `Item ${i}`),
    );
  });
});

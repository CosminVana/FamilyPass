import { afterEach, beforeEach, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { withAcceptedRevision, withNewRevisions } from '~/hooks/useSeenItems/seenItems';
import { unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault, serverItem } from '~/test/items';

import { decryptItems, encryptItemEdit, encryptNewItem } from '../itemCrypto';
import { itemPayloadSchema } from '../itemPayload';
import { isReadable, markOlder, olderItemIds } from '../olderItems';

const login = (password: string) =>
  itemPayloadSchema.parse({ type: 'login', title: 'Netflix', password });

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

it('marks an item the server put back to an earlier version until the user accepts it', async () => {
  const { vault } = makeTestVault();
  const before = serverItem(encryptNewItem(vault, login('old')).request);
  const edit = encryptItemEdit(vault, before, login('new'));
  const after = { ...before, encryptedPayload: edit.encryptedPayload, revision: edit.revision };
  const current = await decryptItems(vault, [after]);
  const seen = withNewRevisions(new Map(), current.filter(isReadable))!;

  const restored = await decryptItems(vault, [before]);

  expect(markOlder(current, seen)).toBe(current);
  expect(restored[0]).toMatchObject({ status: 'ok', payload: { password: 'old' } });
  expect(olderItemIds(markOlder(restored, seen))).toEqual([before.id]);
  expect(markOlder(restored, withAcceptedRevision(seen, before)!)).toBe(restored);
});

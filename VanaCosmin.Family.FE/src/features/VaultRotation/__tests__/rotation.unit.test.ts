import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  aadFolder,
  aadItem,
  aadItemKey,
  aadOwnVaultKey,
  aadVaultMetadata,
  aadVaultRoster,
  checkRoster,
  decrypt,
  decryptJson,
  encrypt,
  encryptJson,
  fingerprint,
  fromBase64,
  generateItemKey,
  grantSignatureMessage,
  keyRing,
  openVaultKey,
  toBase64,
  toHex,
  type VaultRoster,
  verify,
} from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import type { VaultRotationSnapshotResponse } from '~/store';
import {
  makeTestAccount,
  TEST_ITEM_ID,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import type { VaultDamage } from '../damage';
import { RETRY, retryOnConflict } from '../rotateVault';
import { buildRotation, memberListStop, type RotationRecipient, RotationStop } from '../rotation';

const CAROL = '33333333-4444-4555-8666-777777777777';
const FOLDER = '01234567-89ab-4def-8123-456789abcdef';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const bobFingerprint = () => fingerprint(bob().userId, bob().encPublicKey, bob().sigPublicKey);
const payload = {
  type: 'login',
  title: 'Netflix',
  username: 'family@example.com',
  urls: ['https://netflix.com'],
};

const member = (userId: string, status: 'Active' | 'PendingKey' | 'Invited' = 'Active') => ({
  userId,
  email: `${userId.slice(0, 4)}@example.com`,
  displayName: userId === CAROL ? 'Carol' : null,
  permission: 'Edit' as const,
  status,
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

function setup() {
  const roster: VaultRoster['members'] = [
    { userId: TEST_USER_ID, permission: 'manage', fingerprint: ownFingerprint() },
    { userId: TEST_OTHER_USER_ID, permission: 'edit', fingerprint: bobFingerprint() },
    { userId: CAROL, permission: 'view', fingerprint: 'fp-carol' },
  ];
  const { vault, vaultKey } = makeTestVault({ rosterVersion: 4, roster });
  const itemKey = generateItemKey();
  const snapshot: VaultRotationSnapshotResponse = {
    currentKeyVersion: 1,
    rosterVersion: 4,
    encryptedMetadata: vault.encryptedMetadata,
    encryptedRoster: vault.encryptedRoster,
    members: [member(TEST_USER_ID), member(TEST_OTHER_USER_ID)],
    items: [
      {
        id: TEST_ITEM_ID,
        revision: 2,
        encryptedItemKey: toBase64(
          encrypt(vaultKey, itemKey, aadItemKey(TEST_VAULT_ID, TEST_ITEM_ID, 1)),
        ),
        itemKeyVaultKeyVersion: 1,
        encryptedPayload: toBase64(encryptJson(itemKey, payload, aadItem(TEST_ITEM_ID, 2))),
        deletedAt: null,
        revisions: [
          {
            revision: 1,
            encryptedPayload: toBase64(
              encryptJson(itemKey, { ...payload, title: 'Old' }, aadItem(TEST_ITEM_ID, 1)),
            ),
          },
        ],
      },
    ],
    folders: [
      {
        id: FOLDER,
        encryptedName: toBase64(
          encryptJson(vaultKey, { name: 'Streaming' }, aadFolder(TEST_VAULT_ID, FOLDER, 1)),
        ),
        keyVersion: 1,
      },
    ],
  };
  const recipients = new Map<string, RotationRecipient>([
    [
      TEST_OTHER_USER_ID,
      {
        userId: TEST_OTHER_USER_ID,
        name: 'Bob',
        email: 'bob@example.com',
        encPublicKey: bob().encPublicKey,
        fingerprint: bobFingerprint(),
        state: 'match',
      },
    ],
  ]);
  return { vaultKey, itemKey, snapshot, recipients };
}

const stopOf = (build: () => unknown): RotationStop => {
  try {
    build();
  } catch (error) {
    if (error instanceof RotationStop) return error;
    throw error;
  }
  throw new Error('The rotation was built.');
};

describe('buildRotation', () => {
  it('re-encrypts everything under a new key that the old keys cannot open', () => {
    const { vaultKey: oldVaultKey, itemKey: oldItemKey, snapshot, recipients } = setup();

    const built = buildRotation(TEST_VAULT_ID, snapshot, recipients);
    const { request, vaultKey: newVaultKey } = built;

    expect(request).toMatchObject({ expectedKeyVersion: 1, newKeyVersion: 2, rosterVersion: 5 });
    const item = request.items[0];
    const newItemKey = decrypt(
      newVaultKey,
      fromBase64(item.encryptedItemKey),
      aadItemKey(TEST_VAULT_ID, TEST_ITEM_ID, 2),
    );
    expect(toHex(newItemKey)).not.toBe(toHex(oldItemKey));
    expect(
      decryptJson(newItemKey, fromBase64(item.encryptedPayload), aadItem(TEST_ITEM_ID, 2)),
    ).toEqual(payload);
    expect(
      decryptJson(
        newItemKey,
        fromBase64(item.revisions[0].encryptedPayload),
        aadItem(TEST_ITEM_ID, 1),
      ),
    ).toMatchObject({ title: 'Old' });

    expect(() =>
      decrypt(oldItemKey, fromBase64(item.encryptedPayload), aadItem(TEST_ITEM_ID, 2)),
    ).toThrow();
    expect(() =>
      decrypt(oldItemKey, fromBase64(item.revisions[0].encryptedPayload), aadItem(TEST_ITEM_ID, 1)),
    ).toThrow();
    expect(() =>
      decrypt(
        oldVaultKey,
        fromBase64(item.encryptedItemKey),
        aadItemKey(TEST_VAULT_ID, TEST_ITEM_ID, 2),
      ),
    ).toThrow();
    expect(() =>
      decrypt(
        oldVaultKey,
        fromBase64(request.encryptedMetadata),
        aadVaultMetadata(TEST_VAULT_ID, 2),
      ),
    ).toThrow();

    expect(
      decryptJson(
        newVaultKey,
        fromBase64(request.folders[0].encryptedName),
        aadFolder(TEST_VAULT_ID, FOLDER, 2),
      ),
    ).toEqual({ name: 'Streaming' });
    expect(
      decryptJson<{ type: string }>(
        newVaultKey,
        fromBase64(request.encryptedMetadata),
        aadVaultMetadata(TEST_VAULT_ID, 2),
      ),
    ).toMatchObject({ type: 'shared' });
    const roster = decryptJson<VaultRoster>(
      newVaultKey,
      fromBase64(request.encryptedRoster),
      aadVaultRoster(TEST_VAULT_ID, 2, 5),
    );
    expect(roster.members.map((entry) => entry.userId)).toEqual([TEST_USER_ID, TEST_OTHER_USER_ID]);
    expect(roster.removed).toEqual([{ userId: CAROL, keyVersion: 1 }]);
    expect(built.report).toEqual([
      {
        id: TEST_ITEM_ID,
        type: 'login',
        title: 'Netflix',
        username: 'family@example.com',
        url: 'https://netflix.com',
        deleted: false,
      },
    ]);
  });

  it('wraps the new key for the user under AK and seals it with a signed grant for the others', () => {
    const { snapshot, recipients } = setup();

    const { request, vaultKey } = buildRotation(TEST_VAULT_ID, snapshot, recipients);

    const own = request.members.find((m) => m.userId === TEST_USER_ID)!;
    expect(own).toMatchObject({ wrapType: 'AccountKey', grantSignature: null });
    expect(
      toHex(
        keyRing.decryptWithAccountKey(
          fromBase64(own.encryptedVaultKey),
          aadOwnVaultKey(TEST_VAULT_ID, 2, TEST_USER_ID),
        ),
      ),
    ).toBe(toHex(vaultKey));

    const forBob = request.members.find((m) => m.userId === TEST_OTHER_USER_ID)!;
    const sealed = fromBase64(forBob.encryptedVaultKey);
    expect(
      toHex(openVaultKey(sealed, bob().encPublicKey, bob().encPrivateKey, TEST_VAULT_ID, 2)),
    ).toBe(toHex(vaultKey));
    expect(
      verify(
        fromBase64(forBob.grantSignature!),
        grantSignatureMessage(TEST_VAULT_ID, 2, TEST_OTHER_USER_ID, bob().encPublicKey, sealed),
        keyRing.sigPublicKey,
      ),
    ).toBe(true);
    expect(request.members).toHaveLength(2);
  });

  it('only gives copies to members who hold the key', () => {
    const { snapshot, recipients } = setup();
    const roster = [
      { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: ownFingerprint() },
      { userId: TEST_OTHER_USER_ID, permission: 'edit' as const, fingerprint: bobFingerprint() },
      { userId: CAROL, permission: 'view' as const, fingerprint: 'fp-carol' },
    ];
    const { vault } = makeTestVault({ rosterVersion: 4, roster });

    const { request } = buildRotation(
      TEST_VAULT_ID,
      {
        ...snapshot,
        encryptedMetadata: vault.encryptedMetadata,
        encryptedRoster: vault.encryptedRoster,
        members: [...snapshot.members, member(CAROL, 'PendingKey')],
        items: [],
        folders: [],
      },
      recipients,
    );

    expect(request.members.map((m) => m.userId)).toEqual([TEST_USER_ID, TEST_OTHER_USER_ID]);
  });

  it("stops when the server lists someone the roster lacks, or a member's keys changed", () => {
    const { snapshot, recipients } = setup();
    const stranger = { ...member('44444444-4444-4555-8666-777777777777'), displayName: 'Mallory' };

    const stop = (fn: () => unknown) => {
      try {
        fn();
      } catch (error) {
        return error instanceof RotationStop ? [error.reason, error.personName] : error;
      }
      return undefined;
    };

    expect(
      stop(() =>
        buildRotation(
          TEST_VAULT_ID,
          { ...snapshot, members: [...snapshot.members, stranger] },
          recipients,
        ),
      ),
    ).toEqual(['notInRoster', 'Mallory']);
    const changed = new Map(recipients);
    changed.set(TEST_OTHER_USER_ID, {
      ...recipients.get(TEST_OTHER_USER_ID)!,
      fingerprint: 'other',
    });
    expect(stop(() => buildRotation(TEST_VAULT_ID, snapshot, changed))?.[0 as never]).toBe(
      'keyChanged',
    );
    const refused = new Map(recipients);
    refused.set(TEST_OTHER_USER_ID, { ...recipients.get(TEST_OTHER_USER_ID)!, state: 'rejected' });
    expect(stop(() => buildRotation(TEST_VAULT_ID, snapshot, refused))?.[0 as never]).toBe(
      'keyChanged',
    );
    expect(stop(() => buildRotation(TEST_VAULT_ID, snapshot, new Map()))?.[0 as never]).toBe(
      'keyChanged',
    );
  });

  it('asks about someone whose keys were never seen, and gives them nothing', () => {
    const { snapshot, recipients } = setup();
    const unknown = { ...recipients.get(TEST_OTHER_USER_ID)!, state: 'new' as const };

    let stopped: unknown;
    try {
      buildRotation(TEST_VAULT_ID, snapshot, new Map([[TEST_OTHER_USER_ID, unknown]]));
    } catch (error) {
      stopped = error;
    }

    expect(stopped).toMatchObject({
      reason: 'unpinned',
      question: { vaultId: TEST_VAULT_ID, userId: TEST_OTHER_USER_ID, recipient: unknown },
    });
  });

  it.each(['the server', 'the vault itself'])(
    'never rotates a personal vault that lists anyone else, when %s says it is personal',
    (source) => {
      const { snapshot, recipients } = setup();
      const roster = [
        { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: ownFingerprint() },
        { userId: TEST_OTHER_USER_ID, permission: 'edit' as const, fingerprint: bobFingerprint() },
      ];
      const inVault = source === 'the vault itself';
      const { vault } = makeTestVault({
        rosterVersion: 4,
        roster,
        type: inVault ? 'Personal' : 'Shared',
      });
      const personal = {
        ...snapshot,
        encryptedMetadata: vault.encryptedMetadata,
        encryptedRoster: vault.encryptedRoster,
      };

      expect(() =>
        buildRotation(TEST_VAULT_ID, personal, recipients, undefined, { personal: !inVault }),
      ).toThrow('personalShared');
    },
  );

  it('signs the new member list so that a device knowing the old one accepts it', () => {
    const { snapshot, recipients } = setup();
    const accepted = { rosterVersion: 4, managers: { [TEST_USER_ID]: ownFingerprint() } };

    const { request, vaultKey, history } = buildRotation(TEST_VAULT_ID, snapshot, recipients);

    const roster = decryptJson<VaultRoster>(
      vaultKey,
      fromBase64(request.encryptedRoster),
      aadVaultRoster(TEST_VAULT_ID, 2, 5),
    );
    const place = { vaultId: TEST_VAULT_ID, keyVersion: 2, rosterVersion: 5 };
    expect(
      checkRoster(place, roster, { ...accepted, rosterHash: roster.proof!.previous! }),
    ).toMatchObject({ status: 'signed', history });
  });

  it('stops for items and folders of an earlier key version', () => {
    const { snapshot, recipients } = setup();
    const roster: VaultRoster['members'] = [
      { userId: TEST_USER_ID, permission: 'manage', fingerprint: ownFingerprint() },
      { userId: TEST_OTHER_USER_ID, permission: 'edit', fingerprint: bobFingerprint() },
    ];
    const { vault } = makeTestVault({ keyVersion: 2, rosterVersion: 5, roster });

    const stopped = stopOf(() =>
      buildRotation(
        TEST_VAULT_ID,
        {
          ...snapshot,
          currentKeyVersion: 2,
          rosterVersion: 5,
          encryptedMetadata: vault.encryptedMetadata,
          encryptedRoster: vault.encryptedRoster,
        },
        recipients,
      ),
    );

    expect(stopped.reason).toBe('damaged');
    expect(stopped.damage).toMatchObject({
      items: [{ id: TEST_ITEM_ID, title: null, part: 'content', deleted: false }],
      folderIds: [FOLDER],
      details: false,
    });
  });

  const garbage = btoa('x'.repeat(80));
  const damagedItem = (
    snapshot: VaultRotationSnapshotResponse,
    change: Partial<VaultRotationSnapshotResponse['items'][number]>,
  ) => ({ ...snapshot, items: [{ ...snapshot.items[0], ...change }] });
  const nothingDamaged = { items: [], folderIds: [], details: false };

  it.each<
    [
      string,
      (snapshot: VaultRotationSnapshotResponse) => VaultRotationSnapshotResponse,
      Partial<VaultDamage>,
    ]
  >([
    [
      "an item's key",
      (snapshot) => damagedItem(snapshot, { encryptedItemKey: garbage }),
      { items: [{ id: TEST_ITEM_ID, title: null, part: 'content', deleted: false }] },
    ],
    [
      'an item',
      (snapshot) => damagedItem(snapshot, { encryptedPayload: garbage }),
      { items: [{ id: TEST_ITEM_ID, title: null, part: 'content', deleted: false }] },
    ],
    [
      'an item in the trash',
      (snapshot) =>
        damagedItem(snapshot, { encryptedPayload: garbage, deletedAt: '2026-12-30T10:00:00Z' }),
      { items: [{ id: TEST_ITEM_ID, title: null, part: 'content', deleted: true }] },
    ],
    [
      'an older version of an item',
      (snapshot) =>
        damagedItem(snapshot, { revisions: [{ revision: 1, encryptedPayload: garbage }] }),
      { items: [{ id: TEST_ITEM_ID, title: 'Netflix', part: 'history', deleted: false }] },
    ],
    [
      'a folder name',
      (snapshot) => ({
        ...snapshot,
        folders: [{ ...snapshot.folders[0], encryptedName: garbage }],
      }),
      { folderIds: [FOLDER] },
    ],
    [
      "the vault's own details",
      (snapshot) => ({ ...snapshot, encryptedMetadata: garbage }),
      { details: true, vaultName: null },
    ],
  ])('stops and says what is damaged when %s does not open', (_, damage, expected) => {
    const { snapshot, recipients } = setup();

    const stopped = stopOf(() => buildRotation(TEST_VAULT_ID, damage(snapshot), recipients));

    expect(stopped.reason).toBe('damaged');
    expect(stopped.damage).toMatchObject({
      vaultId: TEST_VAULT_ID,
      ...nothingDamaged,
      ...expected,
    });
  });

  it('carries over content that opens but has an unknown format', () => {
    const { itemKey, snapshot, recipients } = setup();
    const unknown = { type: 'passkey', title: 'From a newer app' };
    const encryptedPayload = toBase64(encryptJson(itemKey, unknown, aadItem(TEST_ITEM_ID, 2)));

    const { request, vaultKey } = buildRotation(
      TEST_VAULT_ID,
      damagedItem(snapshot, { encryptedPayload }),
      recipients,
    );

    const [item] = request.items;
    const newItemKey = decrypt(
      vaultKey,
      fromBase64(item.encryptedItemKey),
      aadItemKey(TEST_VAULT_ID, TEST_ITEM_ID, 2),
    );
    expect(
      decryptJson(newItemKey, fromBase64(item.encryptedPayload), aadItem(TEST_ITEM_ID, 2)),
    ).toEqual(unknown);
  });
});

describe('memberListStop', () => {
  const self = { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: 'fp-alice' };
  const other = { userId: TEST_OTHER_USER_ID, permission: 'edit' as const, fingerprint: 'fp-bob' };
  const roster = { members: [self, other], removed: [] };
  const listed = [member(TEST_USER_ID), member(TEST_OTHER_USER_ID)];
  const now = new Date('2027-01-01T12:00:00Z');

  it('accepts exactly the people that were confirmed', () => {
    expect(memberListStop(roster, listed)).toBeUndefined();
    expect(
      memberListStop(roster, listed, {
        confirmed: [TEST_USER_ID, TEST_OTHER_USER_ID.toUpperCase()],
      }),
    ).toBeUndefined();
  });

  it('stops when someone would get the key, or miss it, without having been confirmed', () => {
    expect(memberListStop(roster, listed, { confirmed: [TEST_USER_ID] })?.reason).toBe(
      'listChanged',
    );
    expect(
      memberListStop(roster, [listed[0]], { confirmed: [TEST_USER_ID, TEST_OTHER_USER_ID] })
        ?.reason,
    ).toBe('listChanged');
  });

  it('stops for a removed person in any status, on every device that reads the roster', () => {
    const removed = { members: [self], removed: [{ userId: CAROL, keyVersion: 1 }] };

    for (const status of ['Active', 'PendingKey', 'Invited'] as const)
      expect(memberListStop(removed, [listed[0], member(CAROL, status)])).toMatchObject({
        reason: 'stillListed',
        personName: 'Carol',
      });
  });

  it('stops for someone the server keeps listing after their access end', () => {
    const until = (expiresAt: string) => ({ ...roster, members: [self, { ...other, expiresAt }] });

    expect(memberListStop(until('2027-01-01T00:00:00Z'), listed, {}, now)?.reason).toBe(
      'stillListed',
    );
    expect(memberListStop(until('2027-01-02T00:00:00Z'), listed, {}, now)).toBeUndefined();
  });
});

describe('retryOnConflict', () => {
  it('starts over after a 409 and gives up after the last try', async () => {
    let calls = 0;
    const done = await retryOnConflict(() => {
      calls += 1;
      return Promise.resolve(calls < 2 ? RETRY : { result: 'done' as const, report: [] });
    });
    expect(done.result).toBe('done');
    expect(calls).toBe(2);

    calls = 0;
    const conflict = await retryOnConflict(() => {
      calls += 1;
      return Promise.resolve(RETRY);
    }, 3);
    expect(conflict).toEqual({ result: 'conflict' });
    expect(calls).toBe(3);
  });
});

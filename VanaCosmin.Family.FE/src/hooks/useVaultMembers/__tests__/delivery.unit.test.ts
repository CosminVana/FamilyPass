import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  aadOwnVaultKey,
  decrypt,
  fromBase64,
  keyRing,
  type KnownVault,
  type PinnedContact,
  signRoster,
  toBase64,
  vaultKeyHash,
} from '~/crypto';
import {
  contactsStore,
  decryptContactsData,
  encryptContactsData,
  lookupPerson,
} from '~/hooks/useContacts';
import { hasSealedGrant } from '~/hooks/useVaultSummaries';
import { api, type VaultResponse } from '~/store';
import {
  fixedBytes,
  makeTestAccount,
  rosterSignerOf,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  type TestAccount,
  unlockTestKeyRing,
} from '~/test/crypto';
import {
  fingerprintOf,
  makeSealedVault,
  publicKeysOf,
  sealedRoster,
  type SealedVaultOptions,
} from '~/test/grants';
import { makeTestVault } from '~/test/items';

import {
  acceptGrant,
  approveGrant,
  checkGrant,
  deliverPendingKeys,
  needsRecheck,
} from '../delivery';
import { grantOutcomes } from '../grantOutcomes';
import { grantProblem } from '../grantProblem';
import type { GrantResult } from '../grants';
import { rememberKnownVaults } from '../knownVaults';

const CAROL_ID = 'cccccccc-0000-4000-8000-000000000003';
const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const carol = () => makeTestAccount('carol', CAROL_ID);

let people: Map<string, TestAccount>;
let contactsBlob: string | null;
let rewrapped: { vaultId: string; encryptedVaultKey: string; keyVersion: number }[];
let rewrapFails: boolean;
let contactsSaves: number;

const dispatch = ((action: unknown) =>
  typeof action === 'function' ? (action as (d: unknown) => unknown)(dispatch) : action) as <T>(
  action: T,
) => T extends (...args: never[]) => infer R ? R : T;

const reply = (answer: () => unknown) => () => ({
  unwrap: () => new Promise((resolve) => resolve(answer())),
});
const fail = (status: number) => {
  throw Object.assign(new Error(`HTTP ${status}`), { status });
};
const stub = (endpoint: { initiate: unknown }, answer: (input: never) => unknown) =>
  vi
    .spyOn(endpoint as { initiate: (input: never) => unknown }, 'initiate')
    .mockImplementation((input) => reply(() => answer(input)));

const pin = (
  account: TestAccount,
  overrides: Partial<PinnedContact> = {},
): [string, PinnedContact] => [
  account.userId,
  {
    fingerprint: fingerprintOf(account),
    trust: 'tofu',
    pinnedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  },
];
const serveContacts = (pins: [string, PinnedContact][], vaults: [string, KnownVault][] = []) => {
  contactsBlob = encryptContactsData({ contacts: new Map(pins), vaults: new Map(vaults) });
};
const saved = () => decryptContactsData(contactsBlob);

const sealed = (options: Partial<SealedVaultOptions> = {}) =>
  makeSealedVault({ id: TEST_VAULT_ID, granter: bob(), ...options });
const keyOf = (version: number) => fixedBytes(`sealed-vk/${TEST_VAULT_ID}/${version}`);
const firstRoster = () =>
  signRoster(
    { vaultId: TEST_VAULT_ID, keyVersion: 1, rosterVersion: 1 },
    sealedRoster(bob()),
    [],
    rosterSignerOf(bob()),
  ).history;
const known = (overrides: Partial<KnownVault> = {}): KnownVault => ({
  keyVersion: 1,
  rosterVersion: 1,
  keyHash: vaultKeyHash(TEST_VAULT_ID, 1, keyOf(1)),
  managers: { [TEST_OTHER_USER_ID]: fingerprintOf(bob()) },
  rosterHash: firstRoster().previous,
  ...overrides,
});

const accept = (vault: VaultResponse): Promise<GrantResult> => dispatch(acceptGrant(vault));
const expectRefused = async (vault: VaultResponse, reason: string) => {
  expect(await accept(vault)).toMatchObject({ status: 'refused', reason });
  expect(rewrapped).toEqual([]);
  expect(keyRing.hasVaultKey(vault.id, vault.currentKeyVersion)).toBe(false);
};

beforeEach(async () => {
  await unlockTestKeyRing();
  people = new Map([bob(), carol()].map((account) => [account.userId, account]));
  rewrapped = [];
  rewrapFails = false;
  contactsSaves = 0;
  serveContacts([pin(bob())]);

  stub(api.endpoints.userKeys, (id: string) => {
    const account = people.get(id);
    return account ? publicKeysOf(account) : fail(404);
  });
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: contactsBlob,
    rowVersion: 'v1',
  }));
  stub(api.endpoints.updateContacts, (input: { encryptedContacts: string }) => {
    contactsSaves += 1;
    contactsBlob = input.encryptedContacts;
    return { encryptedContacts: contactsBlob, rowVersion: 'v1' };
  });
  stub(api.endpoints.updateOwnVaultKey, (input: (typeof rewrapped)[number]) => {
    if (rewrapFails) fail(500);
    rewrapped.push(input);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

describe('acceptGrant', () => {
  it('accepts and re-wraps a correct grant from a pinned manager', async () => {
    expect(await accept(sealed())).toEqual({ status: 'accepted', saved: true });

    expect(keyRing.vaultKeyHash(TEST_VAULT_ID, 1)).toBe(vaultKeyHash(TEST_VAULT_ID, 1, keyOf(1)));
    expect(rewrapped).toHaveLength(1);
    expect(
      decrypt(
        makeTestAccount().accountKey,
        fromBase64(rewrapped[0].encryptedVaultKey),
        aadOwnVaultKey(TEST_VAULT_ID, 1, TEST_USER_ID),
      ),
    ).toEqual(keyOf(1));
  });

  it.each([
    ['no signature', () => sealed({ signer: null })],
    ['a signature by someone else', () => sealed({ signer: carol() })],
    [
      'a zero signature',
      () => {
        const vault = sealed();
        vault.membership.grantSignature = toBase64(new Uint8Array(64));
        return vault;
      },
    ],
  ])('refuses a sealed key with %s', async (_, vault) => {
    expect(hasSealedGrant(vault())).toBe(true);
    await expectRefused(vault(), 'badSignature');
  });

  it('refuses a member list that does not list the user', async () => {
    await expectRefused(sealed({ roster: sealedRoster(bob()).slice(0, 1) }), 'rosterRefused');
  });

  it('refuses a granter who is not a manager, or is listed with other keys', async () => {
    const [granter, self] = sealedRoster(bob());

    await expectRefused(
      sealed({ roster: [{ ...granter, permission: 'edit' }, self] }),
      'rosterRefused',
    );
    await expectRefused(
      sealed({ roster: [{ ...granter, fingerprint: fingerprintOf(carol()) }, self] }),
      'rosterRefused',
    );
  });

  it('refuses a member list that nobody signed, or that a member who is not a manager signed', async () => {
    await expectRefused(sealed({ rosterSigner: null }), 'rosterRefused');

    const roster = [
      ...sealedRoster(bob()),
      { userId: CAROL_ID, permission: 'view' as const, fingerprint: fingerprintOf(carol()) },
    ];
    await expectRefused(sealed({ roster, rosterSigner: carol() }), 'rosterRefused');
  });

  it('refuses a personal vault, another owner, and a grant without a granter', async () => {
    await expectRefused(sealed({ type: 'Personal' }), 'personalVault');
    await expectRefused({ ...sealed(), ownerUserId: CAROL_ID }, 'metadataMismatch');
    const vault = sealed();
    vault.membership.grantedByUserId = null;
    await expectRefused(vault, 'untrustedGranter');
    people.clear();
    await expectRefused(sealed(), 'untrustedGranter');
  });

  it('refuses a granter whose keys changed or were rejected', async () => {
    serveContacts([pin(bob(), { fingerprint: fingerprintOf(carol()) })]);
    await expectRefused(sealed(), 'granterKeysChanged');

    contactsStore.reset();
    serveContacts([pin(bob(), { trust: 'rejected' })]);
    await expectRefused(sealed(), 'granterKeysChanged');
  });

  it('runs every check even when the key ring already holds the key', async () => {
    keyRing.addVaultKey(TEST_VAULT_ID, 1, keyOf(1));

    expect(await accept(sealed({ signer: null }))).toMatchObject({ reason: 'badSignature' });
    expect(rewrapped).toEqual([]);
  });

  it('keeps the key it holds when a grant brings another one for the same version', async () => {
    keyRing.addVaultKey(TEST_VAULT_ID, 1, keyOf(1));
    const before = keyRing.vaultKeyHash(TEST_VAULT_ID, 1);

    expect(await accept(sealed({ vaultKey: fixedBytes('other') }))).toMatchObject({
      status: 'refused',
      reason: 'keyConflict',
    });
    expect(keyRing.vaultKeyHash(TEST_VAULT_ID, 1)).toBe(before);
    expect(rewrapped).toEqual([]);
  });

  it('uses the key for this session when saving the re-wrapped copy fails', async () => {
    rewrapFails = true;

    expect(await accept(sealed())).toEqual({ status: 'accepted', saved: false });
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(true);
  });

  it('refuses everything when the pins cannot be read', async () => {
    contactsBlob = toBase64(new Uint8Array(80));

    expect(await accept(sealed())).toEqual({ status: 'failed' });
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
  });
});

describe('a granter the user never dealt with', () => {
  const invented = () => sealed({ granter: carol() });

  it('asks first, and pins nothing, even when the vault is consistent in itself', async () => {
    expect(await accept(invented())).toMatchObject({
      status: 'needsApproval',
      reason: 'newPerson',
      granter: { userId: CAROL_ID, fingerprint: fingerprintOf(carol()) },
    });

    expect(contactsSaves).toBe(0);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
    expect(rewrapped).toEqual([]);
  });

  it('opens the vault once the user accepts, pinning the fingerprint they were shown', async () => {
    const vault = invented();
    const asked = await accept(vault);
    if (asked.status !== 'needsApproval') throw new Error('Expected a question.');

    await dispatch(approveGrant(vault, asked.granter));

    expect(saved().contacts.get(CAROL_ID)).toMatchObject({
      fingerprint: fingerprintOf(carol()),
      trust: 'tofu',
    });
    expect(grantOutcomes.getSnapshot().get(TEST_VAULT_ID)?.result.status).toBe('accepted');
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(true);
  });

  it('refuses when the server swaps the keys between the question and the yes', async () => {
    const vault = invented();
    const asked = await accept(vault);
    if (asked.status !== 'needsApproval') throw new Error('Expected a question.');
    people.set(CAROL_ID, makeTestAccount('mallory', CAROL_ID));

    await dispatch(approveGrant(vault, asked.granter));

    expect(grantOutcomes.getSnapshot().get(TEST_VAULT_ID)?.result).toMatchObject({
      status: 'refused',
      reason: 'granterKeysChanged',
    });
  });

  it('is not pinned by delivering keys to people the server lists', async () => {
    const { vault } = makeTestVault({ id: TEST_VAULT_ID });
    stub(api.endpoints.pendingVaultMembers, () => [{ userId: CAROL_ID, status: 'PendingKey' }]);

    expect(await dispatch(deliverPendingKeys(vault))).toEqual([
      { userId: CAROL_ID, decision: 'notInRoster', delivered: false },
    ]);

    expect(contactsSaves).toBe(0);
    expect(await dispatch(lookupPerson({ userId: CAROL_ID }))).toMatchObject({
      person: { state: 'new' },
    });
  });

  it('gets no key when a manager removed them and the server lists them as waiting again', async () => {
    const { vault } = makeTestVault({
      id: TEST_VAULT_ID,
      removed: [{ userId: CAROL_ID, keyVersion: 0 }],
    });
    const confirm = stub(api.endpoints.confirmVaultMember, () => undefined);
    stub(api.endpoints.pendingVaultMembers, () => [{ userId: CAROL_ID, status: 'PendingKey' }]);

    expect(await dispatch(deliverPendingKeys(vault))).toEqual([
      { userId: CAROL_ID, decision: 'notInRoster', delivered: false },
    ]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('never gets the key of a personal vault delivered', async () => {
    const { vault } = makeTestVault({ id: TEST_VAULT_ID });
    const pending = stub(api.endpoints.pendingVaultMembers, () => [
      { userId: CAROL_ID, status: 'PendingKey' },
    ]);

    expect(await dispatch(deliverPendingKeys({ ...vault, type: 'Personal' }))).toEqual([]);
    expect(pending).not.toHaveBeenCalled();
  });
});

describe('a known vault (across sessions)', () => {
  it('refuses another key for the version it knows', async () => {
    serveContacts([pin(bob())], [[TEST_VAULT_ID, known()]]);

    await expectRefused(sealed({ vaultKey: fixedBytes('other') }), 'keyConflict');
    expect((await accept(sealed())).status).toBe('accepted');
  });

  it('refuses a lower key or member list version', async () => {
    serveContacts(
      [pin(bob())],
      [[TEST_VAULT_ID, known({ keyVersion: 3, rosterVersion: 4, keyHash: 'ab'.repeat(32) })]],
    );

    await expectRefused(sealed({ keyVersion: 2, rosterVersion: 5 }), 'rollback');
    await expectRefused(sealed({ keyVersion: 4, rosterVersion: 3 }), 'rollback');
  });

  it('accepts a new key from a manager it knows, pinned or not', async () => {
    serveContacts([], [[TEST_VAULT_ID, known()]]);

    const next = sealed({ keyVersion: 2, rosterVersion: 2, history: firstRoster() });
    expect((await accept(next)).status).toBe('accepted');
  });

  it('asks about a new key from anyone else, even a pinned person, and remembers the yes', async () => {
    serveContacts([pin(bob()), pin(carol())], [[TEST_VAULT_ID, known()]]);
    const vault = sealed({
      granter: carol(),
      keyVersion: 2,
      rosterVersion: 2,
      history: firstRoster(),
    });

    const asked = await accept(vault);
    expect(asked).toMatchObject({ status: 'needsApproval', reason: 'notKnownManager' });
    if (asked.status !== 'needsApproval') return;
    await dispatch(approveGrant(vault, asked.granter));

    expect(grantOutcomes.getSnapshot().get(TEST_VAULT_ID)?.result.status).toBe('accepted');
  });

  it('asks when a known manager comes back with other keys and no pin', async () => {
    serveContacts([], [[TEST_VAULT_ID, known()]]);
    people.set(TEST_OTHER_USER_ID, makeTestAccount('mallory', TEST_OTHER_USER_ID));
    const vault = sealed({
      granter: makeTestAccount('mallory', TEST_OTHER_USER_ID),
      keyVersion: 2,
      rosterVersion: 2,
    });

    expect(await accept(vault)).toMatchObject({ status: 'needsApproval', reason: 'newPerson' });
  });

  it('is recorded once its checks pass, without touching the pins, and saved only when it changed', async () => {
    const vault = sealed();
    await dispatch(rememberKnownVaults([vault]));
    expect(contactsSaves).toBe(0);

    await accept(vault);
    await dispatch(rememberKnownVaults([vault]));
    await dispatch(rememberKnownVaults([vault]));

    expect(contactsSaves).toBe(1);
    expect(saved()).toMatchObject({
      contacts: new Map([pin(bob())]),
      vaults: new Map([[TEST_VAULT_ID, known()]]),
    });
  });
});

describe('checkGrant, needsRecheck and grantProblem', () => {
  const outcomeOf = () => grantOutcomes.getSnapshot().get(TEST_VAULT_ID);
  const pins = () => contactsStore.getSnapshot().contacts;

  it('shows the check, then its outcome, and forgets it on lock', async () => {
    const vault = sealed({ granter: carol() });
    expect(grantProblem(vault, grantOutcomes.getSnapshot())).toBe('checkingKey');

    await dispatch(checkGrant(vault));

    expect(grantProblem(vault, grantOutcomes.getSnapshot())).toBe('needsApproval');
    expect(grantProblem(sealed(), grantOutcomes.getSnapshot())).toBe('checkingKey');
    keyRing.lock();
    expect(grantOutcomes.getSnapshot().size).toBe(0);
  });

  it('checks again once the pin of the granter changed, and not before', async () => {
    const vault = sealed({ granter: carol() });
    expect(needsRecheck(vault, undefined, pins())).toBe(true);
    await dispatch(checkGrant(vault));
    expect(needsRecheck(vault, outcomeOf(), pins())).toBe(false);

    expect(needsRecheck(vault, outcomeOf(), new Map([pin(carol())]))).toBe(true);
    expect(needsRecheck(sealed({ granter: carol() }), outcomeOf(), pins())).toBe(true);
  });

  it('names a refusal, a changed granter and a failed check', async () => {
    const problem = async (vault: VaultResponse) => {
      await dispatch(checkGrant(vault));
      return grantProblem(vault, grantOutcomes.getSnapshot());
    };

    expect(await problem(sealed({ signer: null }))).toBe('keyRefused');
    contactsStore.reset();
    serveContacts([pin(bob(), { trust: 'rejected' })]);
    expect(await problem(sealed())).toBe('granterChanged');
    contactsStore.reset();
    contactsBlob = toBase64(new Uint8Array(80));
    expect(await problem(sealed())).toBe('keyCheckFailed');
  });

  it('drops the result of a check that a lock interrupted', async () => {
    const running = dispatch(checkGrant(sealed()));
    keyRing.lock();
    await running;

    expect(grantOutcomes.getSnapshot().size).toBe(0);
    expect(rewrapped).toEqual([]);
  });
});

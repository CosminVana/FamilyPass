import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fingerprint, fromBase64, keyRing, openVaultKey, toHex } from '~/crypto';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import {
  buildGrant,
  confirmationDecision,
  decryptRoster,
  grantRosterProblem,
  verifyGrant,
} from '../grants';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);

describe('grants', () => {
  it('seals the current key to the recipient and signs the grant string', () => {
    const { vaultKey } = makeTestVault({ keyVersion: 2 });
    const recipient = bob();

    const grant = buildGrant(TEST_VAULT_ID, 2, recipient.userId, recipient.encPublicKey);

    const sealed = fromBase64(grant.encryptedVaultKey);
    expect(sealed).toHaveLength(100);
    const opened = openVaultKey(
      sealed,
      recipient.encPublicKey,
      recipient.encPrivateKey,
      TEST_VAULT_ID,
      2,
    );
    expect(toHex(opened)).toBe(toHex(vaultKey));
    const signature = fromBase64(grant.grantSignature);
    expect(
      verifyGrant(
        TEST_VAULT_ID,
        2,
        recipient.userId,
        recipient.encPublicKey,
        sealed,
        signature,
        keyRing.sigPublicKey,
      ),
    ).toBe(true);
    expect(() =>
      openVaultKey(sealed, recipient.encPublicKey, recipient.encPrivateKey, TEST_VAULT_ID, 1),
    ).toThrow();
  });

  it('refuses a grant for other keys, another recipient, another signer or a changed box', () => {
    makeTestVault();
    const recipient = bob();
    const grant = buildGrant(TEST_VAULT_ID, 1, recipient.userId, recipient.encPublicKey);
    const sealed = fromBase64(grant.encryptedVaultKey);
    const signature = fromBase64(grant.grantSignature);
    const check = (
      overrides: Partial<{
        version: number;
        userId: string;
        encPub: Uint8Array;
        sealed: Uint8Array;
        sigPub: Uint8Array;
      }>,
    ) =>
      verifyGrant(
        TEST_VAULT_ID,
        overrides.version ?? 1,
        overrides.userId ?? recipient.userId,
        overrides.encPub ?? recipient.encPublicKey,
        overrides.sealed ?? sealed,
        signature,
        overrides.sigPub ?? keyRing.sigPublicKey,
      );

    expect(check({})).toBe(true);
    expect(check({ version: 2 })).toBe(false);
    expect(check({ userId: TEST_USER_ID })).toBe(false);
    expect(check({ encPub: makeTestAccount('carol').encPublicKey })).toBe(false);
    expect(check({ sigPub: recipient.sigPublicKey })).toBe(false);
    const tampered = sealed.slice();
    tampered[10] ^= 1;
    expect(check({ sealed: tampered })).toBe(false);
    expect(check({ sigPub: new Uint8Array(3) })).toBe(false);
  });

  it('decrypts the roster with the key in the key ring', () => {
    const roster = [
      {
        userId: TEST_USER_ID,
        permission: 'manage' as const,
        fingerprint: fingerprint(TEST_USER_ID, keyRing.encPublicKey, keyRing.sigPublicKey),
      },
    ];
    const { vault } = makeTestVault({ rosterVersion: 3, roster });

    expect(decryptRoster(vault.id, 1, 3, vault.encryptedRoster)).toMatchObject({
      members: roster,
      removed: [],
    });
    expect(() => decryptRoster(vault.id, 1, 2, vault.encryptedRoster)).toThrow();
  });
});

describe('confirmationDecision (auto-confirm)', () => {
  const roster = [{ userId: TEST_OTHER_USER_ID, permission: 'view' as const, fingerprint: 'fp-1' }];

  it('confirms only roster members whose current fingerprint matches and whom the pins allow', () => {
    expect(confirmationDecision(roster, TEST_OTHER_USER_ID.toUpperCase(), 'fp-1', 'match')).toBe(
      'confirm',
    );
    expect(confirmationDecision(roster, TEST_OTHER_USER_ID, 'fp-1', 'new')).toBe('confirm');
    expect(confirmationDecision(roster, TEST_OTHER_USER_ID, 'fp-1', 'verifiedMatch')).toBe(
      'confirm',
    );
  });

  it('stops confirming someone once the access end on the roster has passed', () => {
    const until = [{ ...roster[0], expiresAt: '2027-01-01T00:00:00.000Z' }];
    const decide = (now: string) =>
      confirmationDecision(until, TEST_OTHER_USER_ID, 'fp-1', 'match', new Date(now));

    expect(decide('2026-12-31T23:59:59Z')).toBe('confirm');
    expect(decide('2027-01-01T00:00:00Z')).toBe('blocked');
  });

  it('never confirms someone the roster lacks, whose keys changed or whom the pins refuse', () => {
    expect(confirmationDecision(roster, TEST_USER_ID, 'fp-1', 'match')).toBe('notInRoster');
    expect(confirmationDecision(roster, TEST_OTHER_USER_ID, 'fp-2', 'new')).toBe(
      'fingerprintMismatch',
    );
    expect(confirmationDecision(roster, TEST_OTHER_USER_ID, 'fp-1', 'changed')).toBe('blocked');
    expect(confirmationDecision(roster, TEST_OTHER_USER_ID, 'fp-1', 'rejected')).toBe('blocked');
  });
});

describe('grantRosterProblem (recipient)', () => {
  it('requires the recipient on the roster and the granter as a manager with the signing keys', () => {
    const granter = bob();
    const granterFp = fingerprint(granter.userId, granter.encPublicKey, granter.sigPublicKey);
    const roster = [
      { userId: TEST_USER_ID, permission: 'view' as const, fingerprint: 'fp-me' },
      { userId: granter.userId, permission: 'manage' as const, fingerprint: granterFp },
    ];

    expect(grantRosterProblem(roster, TEST_USER_ID, granter.userId, granterFp)).toBeUndefined();
    expect(grantRosterProblem(roster.slice(1), TEST_USER_ID, granter.userId, granterFp)).toBe(
      'selfNotListed',
    );
    expect(grantRosterProblem(roster, TEST_USER_ID, granter.userId, 'other')).toBe(
      'granterNotManager',
    );
    expect(
      grantRosterProblem(
        [roster[0], { ...roster[1], permission: 'edit' }],
        TEST_USER_ID,
        granter.userId,
        granterFp,
      ),
    ).toBe('granterNotManager');
  });
});

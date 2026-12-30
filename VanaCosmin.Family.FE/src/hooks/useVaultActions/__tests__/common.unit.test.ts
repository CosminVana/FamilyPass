import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  aadVaultMetadata,
  aadVaultRoster,
  checkRoster,
  fromBase64,
  keyRing,
  type VaultMetadata,
  type VaultRoster,
} from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { TEST_OTHER_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';
import { HUES } from '~/theme';

import { buildHandOver, buildNewVault, encryptVaultMetadata } from '../common';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('buildNewVault', () => {
  it('builds a family vault owned by the family, with the creator as its manager', () => {
    const familyId = '0f1e2d3c-4b5a-4968-8776-655443322110';
    const { request } = buildNewVault({ name: 'Family', hue: 'green', icon: 'home' }, familyId);
    keyRing.loadOwnVaultKey(request.id, 1, fromBase64(request.ownVaultKey));
    const metadata = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      request.id,
      1,
      fromBase64(request.encryptedMetadata),
      aadVaultMetadata(request.id, 1),
    );
    const roster = keyRing.decryptJsonWithVaultKey<VaultRoster>(
      request.id,
      1,
      fromBase64(request.encryptedRoster),
      aadVaultRoster(request.id, 1, 1),
    );

    expect(request).toMatchObject({ type: 'Family', familyId, rosterVersion: 1 });
    expect(metadata).toMatchObject({ name: 'Family', type: 'family', owner: familyId });
    expect(roster.members).toEqual([
      { userId: keyRing.userId, permission: 'manage', fingerprint: ownFingerprint() },
    ]);
  });

  it('builds a shared vault without a family', () => {
    const { request } = buildNewVault({ name: 'Streaming', hue: 'teal', icon: 'tv' });
    expect(request.type).toBe('Shared');
    expect('familyId' in request).toBe(false);
  });

  it('encrypts the metadata, roster and own key copy with their AADs', () => {
    const { request, vaultKey } = buildNewVault({ name: 'Streaming', hue: 'teal', icon: 'tv' });
    const userId = keyRing.userId;

    keyRing.loadOwnVaultKey(request.id, 1, fromBase64(request.ownVaultKey));
    const metadata = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      request.id,
      1,
      fromBase64(request.encryptedMetadata),
      aadVaultMetadata(request.id, 1),
    );
    const roster = keyRing.decryptJsonWithVaultKey<VaultRoster>(
      request.id,
      1,
      fromBase64(request.encryptedRoster),
      aadVaultRoster(request.id, 1, 1),
    );

    expect(request).toMatchObject({ type: 'Shared', rosterVersion: 1 });
    expect(request.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(metadata).toEqual({
      name: 'Streaming',
      icon: 'tv',
      colour: HUES.teal,
      type: 'shared',
      owner: userId,
    });
    expect(roster).toMatchObject({
      members: [{ userId, permission: 'manage', fingerprint: ownFingerprint() }],
      proof: { by: userId, previous: null, steps: [] },
    });
    expect(
      checkRoster({ vaultId: request.id, keyVersion: 1, rosterVersion: 1 }, roster).status,
    ).toBe('signed');
    expect(vaultKey).toHaveLength(32);
    expect(JSON.stringify(request)).not.toContain('Streaming');
    expect(() =>
      keyRing.loadOwnVaultKey(TEST_VAULT_ID, 1, fromBase64(request.ownVaultKey)),
    ).toThrow();
  });
});

describe('encryptVaultMetadata', () => {
  it('re-encrypts the details under the current key, repeating type and owner', () => {
    const { vault } = makeTestVault({ name: 'Streaming', icon: 'tv', colour: HUES.teal });
    const summary = summarizeVault(vault);

    const encryptedMetadata = encryptVaultMetadata(summary, {
      name: 'Films',
      hue: 'plum',
      icon: 'card',
    });
    const metadata = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      vault.id,
      vault.currentKeyVersion,
      fromBase64(encryptedMetadata),
      aadVaultMetadata(vault.id, vault.currentKeyVersion),
    );

    expect(metadata).toEqual({
      name: 'Films',
      icon: 'card',
      colour: HUES.plum,
      type: 'shared',
      owner: vault.ownerUserId,
    });
    expect(summarizeVault({ ...vault, encryptedMetadata }).problem).toBeUndefined();
  });
});

describe('buildHandOver', () => {
  it('names the new owner in the details and keeps everything else', () => {
    const { vault } = makeTestVault({ name: 'Streaming', icon: 'tv', colour: HUES.teal });
    const { vaultId, handOver } = buildHandOver(summarizeVault(vault), TEST_OTHER_USER_ID);
    const metadata = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      vault.id,
      vault.currentKeyVersion,
      fromBase64(handOver.encryptedMetadata),
      aadVaultMetadata(vault.id, vault.currentKeyVersion),
    );

    expect({ ...handOver, vaultId, encryptedMetadata: metadata }).toEqual({
      vaultId: vault.id,
      newOwnerUserId: TEST_OTHER_USER_ID,
      keyVersion: vault.currentKeyVersion,
      rowVersion: vault.rowVersion,
      encryptedMetadata: {
        name: 'Streaming',
        icon: 'tv',
        colour: HUES.teal,
        type: 'shared',
        owner: TEST_OTHER_USER_ID,
      },
    });
  });

  it('is accepted by the others only when the server names the same new owner', () => {
    const { vault } = makeTestVault({ name: 'Streaming' });
    const { encryptedMetadata } = buildHandOver(summarizeVault(vault), TEST_OTHER_USER_ID).handOver;
    const handedOver = { ...vault, encryptedMetadata };

    expect(summarizeVault(handedOver).problem).toBe('mismatch');
    expect(summarizeVault({ ...handedOver, ownerUserId: TEST_OTHER_USER_ID })).toMatchObject({
      name: 'Streaming',
      ownerUserId: TEST_OTHER_USER_ID,
    });
  });
});

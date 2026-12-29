import {
  aadVaultMetadata,
  aadVaultRoster,
  encryptJson,
  fingerprint,
  generateVaultKey,
  keyRing,
  toBase64,
  type VaultMetadata,
  type VaultRoster,
} from '~/crypto';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { CreateItemInput, ItemResponse, VaultResponse } from '~/store';
import { HUES } from '~/theme';

import { TEST_USER_ID, TEST_VAULT_ID } from './crypto';

export interface TestVault {
  vault: VaultResponse;
  vaultKey: Uint8Array;
}

export function makeTestVault({
  id = TEST_VAULT_ID,
  keyVersion = 1,
  rosterVersion = 1,
  permission = 'Manage',
  name,
  type = 'Shared',
  colour = HUES.deep,
  icon,
  roster,
  removed,
  memberCount = roster?.length ?? 1,
}: {
  id?: string;
  keyVersion?: number;
  rosterVersion?: number;
  permission?: 'View' | 'Edit' | 'Manage';
  name?: string;
  type?: VaultResponse['type'];
  colour?: string;
  icon?: string;
  memberCount?: number;
  roster?: VaultRoster['members'];
  removed?: VaultRoster['removed'];
} = {}): TestVault {
  const vaultKey = generateVaultKey();
  keyRing.addVaultKey(id, keyVersion, vaultKey.slice());

  const metadata: VaultMetadata = {
    name: name ?? '',
    colour,
    type: type.toLowerCase() as VaultMetadata['type'],
    owner: TEST_USER_ID,
    ...(icon ? { icon } : {}),
  };
  const members = roster ?? [
    {
      userId: keyRing.userId,
      permission: permission.toLowerCase() as 'view' | 'edit' | 'manage',
      fingerprint: fingerprint(keyRing.userId, keyRing.encPublicKey, keyRing.sigPublicKey),
    },
  ];

  return {
    vaultKey,
    vault: {
      id,
      type,
      ownerUserId: TEST_USER_ID,
      ownerFamilyId: null,
      encryptedMetadata: toBase64(
        encryptJson(vaultKey, metadata, aadVaultMetadata(id, keyVersion)),
      ),
      encryptedRoster: toBase64(
        encryptJson(vaultKey, { members, removed }, aadVaultRoster(id, keyVersion, rosterVersion)),
      ),
      rosterVersion,
      currentKeyVersion: keyVersion,
      rotationPending: false,
      memberCount,
      rowVersion: 'AAAAAAAAB9M=',
      membership: {
        permission,
        status: 'Active',
        keyVersion,
        wrapType: 'AccountKey',
        encryptedVaultKey: toBase64(keyRing.wrapVaultKeyForSelf(id, keyVersion)),
        invitedByUserId: TEST_USER_ID,
        grantedByUserId: null,
        grantSignature: null,
        expiresAt: null,
      },
    },
  };
}

export const testVaultSummary = (overrides: Partial<VaultSummary> = {}): VaultSummary => ({
  id: TEST_VAULT_ID,
  name: 'My vault',
  hue: 'deep',
  icon: 'lock',
  type: 'Personal',
  ownerUserId: TEST_USER_ID,
  ownerName: null,
  ownerFamilyId: null,
  permission: 'Manage',
  rotationPending: false,
  memberCount: 1,
  rosterVersion: 1,
  currentKeyVersion: 1,
  rowVersion: 'AAAAAAAAB9M=',
  roster: [],
  removed: [],
  ...overrides,
});

export const serverItem = (
  request: CreateItemInput,
  overrides: Partial<ItemResponse> = {},
): ItemResponse => ({
  id: request.id,
  vaultId: request.vaultId,
  folderId: null,
  encryptedItemKey: request.encryptedItemKey,
  itemKeyVaultKeyVersion: request.itemKeyVaultKeyVersion,
  encryptedPayload: request.encryptedPayload,
  revision: 1,
  updatedAt: '2026-12-15T09:00:00Z',
  updatedByUserId: TEST_USER_ID,
  deletedAt: null,
  deletedByUserId: null,
  purgeAt: null,
  rowVersion: btoa('00000001'),
  isFavorite: false,
  ...overrides,
});

import type { ApiEndpointBuilder } from '../builder';
import type { UserPublicKeysResponse } from '../users';

export type VaultPermissionName = 'View' | 'Edit' | 'Manage';
export type VaultMemberStatus = 'Invited' | 'PendingKey' | 'Active';

export type VaultMembershipResponse = {
  permission: VaultPermissionName;
  status: VaultMemberStatus;
  keyVersion: number;
  wrapType: 'AccountKey' | 'SealedBox';
  encryptedVaultKey: string | null;
  invitedByUserId: string;
  invitedByName?: string | null;
  grantedByUserId: string | null;
  grantSignature: string | null;
  expiresAt: string | null;
};

export type VaultResponse = {
  id: string;
  type: 'Personal' | 'Shared' | 'Family';
  ownerUserId: string | null;
  ownerName?: string | null;
  ownerFamilyId: string | null;
  encryptedMetadata: string;
  encryptedRoster: string;
  rosterVersion: number;
  currentKeyVersion: number;
  rotationPending: boolean;
  memberCount: number;
  pendingKeyCount?: number;
  rowVersion: string;
  membership: VaultMembershipResponse;
};

export type VaultMemberResponse = {
  userId: string;
  email: string;
  displayName: string | null;
  permission: VaultPermissionName;
  status: VaultMemberStatus;
  invitedByUserId: string;
  expiresAt: string | null;
  keys?: UserPublicKeysResponse | null;
};

export type CreateVaultInput = {
  id: string;
  type: 'Shared' | 'Family';
  familyId?: string;
  encryptedMetadata: string;
  encryptedRoster: string;
  rosterVersion: 1;
  ownVaultKey: string;
};

export type UpdateVaultMetadataInput = {
  vaultId: string;
  encryptedMetadata: string;
  keyVersion: number;
  rowVersion: string;
};

export type VaultRosterInput = { encryptedRoster: string; rosterVersion: number };

export type InviteVaultMemberInput = VaultRosterInput & {
  vaultId: string;
  userId: string;
  permission: VaultPermissionName;
  expiresAt: string | null;
};

export type UpdateVaultRosterInput = VaultRosterInput & { vaultId: string };

export type RemoveVaultMemberInput = { vaultId: string; userId: string; roster?: VaultRosterInput };

export type LeaveVaultInput = {
  vaultId: string;
  handOver?: {
    newOwnerUserId: string;
    encryptedMetadata: string;
    keyVersion: number;
    rowVersion: string;
  };
};

export type UpdateVaultMemberInput = VaultRosterInput & {
  vaultId: string;
  userId: string;
  permission: VaultPermissionName;
  expiresAt: string | null;
};

export type ConfirmVaultMemberInput = {
  vaultId: string;
  userId: string;
  encryptedVaultKey: string;
  keyVersion: number;
  grantSignature: string;
};

export type UpdateOwnVaultKeyInput = {
  vaultId: string;
  encryptedVaultKey: string;
  keyVersion: number;
};

export type VaultRotationSnapshotResponse = {
  currentKeyVersion: number;
  rosterVersion: number;
  encryptedMetadata: string;
  encryptedRoster: string;
  members: VaultMemberResponse[];
  items: {
    id: string;
    revision: number;
    encryptedItemKey: string;
    itemKeyVaultKeyVersion: number;
    encryptedPayload: string;
    deletedAt: string | null;
    revisions: { revision: number; encryptedPayload: string }[];
  }[];
  folders: { id: string; encryptedName: string; keyVersion: number }[];
};

export type RotateVaultInput = {
  vaultId: string;
  expectedKeyVersion: number;
  newKeyVersion: number;
  encryptedMetadata: string;
  encryptedRoster: string;
  rosterVersion: number;
  members: {
    userId: string;
    wrapType: 'AccountKey' | 'SealedBox';
    encryptedVaultKey: string;
    grantSignature: string | null;
  }[];
  items: {
    id: string;
    revision: number;
    encryptedItemKey: string;
    encryptedPayload: string;
    revisions: { revision: number; encryptedPayload: string }[];
  }[];
  folders: { id: string; encryptedName: string }[];
};

type KeyedVault = Pick<VaultResponse, 'id' | 'currentKeyVersion'>;

export function vaultsWithAnotherKey(
  before: readonly KeyedVault[] = [],
  after: readonly KeyedVault[],
): string[] {
  const versions = new Map(before.map((vault) => [vault.id, vault.currentKeyVersion]));
  return after
    .filter((vault) => versions.has(vault.id) && versions.get(vault.id) !== vault.currentKeyVersion)
    .map((vault) => vault.id);
}

export const endpoints = (builder: ApiEndpointBuilder) => ({
  vaults: builder.query<VaultResponse[], void>({
    query: () => ({ url: '/vaults', method: 'GET' }),
    keepUnusedDataFor: 0,
    providesTags: ['Vaults'],
  }),
  vaultMembers: builder.query<VaultMemberResponse[], string>({
    query: (vaultId) => ({ url: `/vaults/${vaultId}/members`, method: 'GET' }),
    providesTags: (_result, _error, vaultId) => [{ type: 'VaultMembers', id: vaultId }],
  }),
  pendingVaultMembers: builder.query<VaultMemberResponse[], string>({
    query: (vaultId) => ({
      url: `/vaults/${vaultId}/members`,
      method: 'GET',
      params: { status: 'PendingKey' },
    }),
    keepUnusedDataFor: 0,
  }),
  vaultRotation: builder.query<VaultRotationSnapshotResponse, string>({
    query: (vaultId) => ({ url: `/vaults/${vaultId}/rotation`, method: 'GET' }),
    keepUnusedDataFor: 0,
  }),
  rotateVault: builder.mutation<void, RotateVaultInput>({
    query: ({ vaultId, ...body }) => ({ url: `/vaults/${vaultId}/rotate`, method: 'POST', body }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
      { type: 'Items', id: vaultId },
      { type: 'Folders', id: vaultId },
    ],
  }),
  inviteVaultMember: builder.mutation<VaultMemberResponse, InviteVaultMemberInput>({
    query: ({ vaultId, ...body }) => ({ url: `/vaults/${vaultId}/members`, method: 'POST', body }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
    ],
  }),
  removeVaultMember: builder.mutation<void, RemoveVaultMemberInput>({
    query: ({ vaultId, userId, roster }) => ({
      url: `/vaults/${vaultId}/members/${userId}`,
      method: 'DELETE',
      body: roster,
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
    ],
  }),
  updateVaultRoster: builder.mutation<void, UpdateVaultRosterInput>({
    query: ({ vaultId, ...body }) => ({ url: `/vaults/${vaultId}/roster`, method: 'PUT', body }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
    ],
  }),
  updateVaultMember: builder.mutation<void, UpdateVaultMemberInput>({
    query: ({ vaultId, userId, ...body }) => ({
      url: `/vaults/${vaultId}/members/${userId}`,
      method: 'PUT',
      body,
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
    ],
  }),
  acceptVaultInvitation: builder.mutation<void, string>({
    query: (vaultId) => ({ url: `/vaults/${vaultId}/members/me/accept`, method: 'POST' }),
    invalidatesTags: ['Vaults'],
  }),
  leaveVault: builder.mutation<void, LeaveVaultInput>({
    query: ({ vaultId, handOver }) => ({
      url: `/vaults/${vaultId}/members/me`,
      method: 'DELETE',
      body: handOver,
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
    ],
  }),
  confirmVaultMember: builder.mutation<void, ConfirmVaultMemberInput>({
    query: ({ vaultId, userId, ...body }) => ({
      url: `/vaults/${vaultId}/members/${userId}/key`,
      method: 'PUT',
      body,
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
    ],
  }),
  updateOwnVaultKey: builder.mutation<void, UpdateOwnVaultKeyInput>({
    query: ({ vaultId, ...body }) => ({
      url: `/vaults/${vaultId}/members/me/key`,
      method: 'PUT',
      body,
    }),
    invalidatesTags: ['Vaults'],
  }),
  createVault: builder.mutation<VaultResponse, CreateVaultInput>({
    query: (body) => ({ url: '/vaults', method: 'POST', body }),
    invalidatesTags: ['Vaults'],
  }),
  updateVaultMetadata: builder.mutation<VaultResponse, UpdateVaultMetadataInput>({
    query: ({ vaultId, ...body }) => ({ url: `/vaults/${vaultId}/metadata`, method: 'PUT', body }),
    invalidatesTags: ['Vaults'],
  }),
  deleteVault: builder.mutation<void, string>({
    query: (vaultId) => ({ url: `/vaults/${vaultId}`, method: 'DELETE' }),
    invalidatesTags: (_result, _error, vaultId) => [
      'Vaults',
      { type: 'VaultMembers', id: vaultId },
      { type: 'Items', id: vaultId },
      { type: 'Folders', id: vaultId },
    ],
  }),
});

export function vaultConflict(error: unknown): VaultResponse | undefined {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 409) return;
  const data = 'data' in error ? error.data : undefined;
  if (!data || typeof data !== 'object' || !('result' in data)) return;
  const result = data.result;
  return result && typeof result === 'object' && 'rowVersion' in result
    ? (result as VaultResponse)
    : undefined;
}

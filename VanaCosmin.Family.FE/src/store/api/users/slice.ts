import type { ApiEndpointBuilder } from '../builder';

export type UserPublicKeysResponse = {
  userId: string;
  email: string | null;
  displayName: string | null;
  publicEncryptionKey: string;
  publicSigningKey: string;
  publicKeySignature: string;
  accountKeyVersion: number;
};

export type PersonResponse = { userId: string; name: string | null; email: string | null };

export type VaultInUseResponse = {
  vaultId: string;
  vaultType: 'Personal' | 'Shared' | 'Family';
  familyName: string | null;
  people: PersonResponse[];
};

export type FamilyHandOverResponse = {
  familyId: string;
  name: string;
  candidates: PersonResponse[];
};

export type UserDeletionPreviewResponse = PersonResponse & {
  deletesPersonalVault: boolean;
  deletedVaultCount: number;
  leftVaultCount: number;
  deletedFamilies: string[];
  leftFamilies: string[];
  vaultsInUse: VaultInUseResponse[];
  handOvers: FamilyHandOverResponse[];
};

export type NewFamilyOwner = { familyId: string; newOwnerId: string };

export type DeleteUserInput = { userId: string; newFamilyOwners: NewFamilyOwner[] };

export type SettingChecksResponse = {
  safe: boolean;
  yourAddress: string | null;
  checks: { setting: string; safe: boolean; problems: string[] }[];
};

export const endpoints = (builder: ApiEndpointBuilder) => ({
  lookupUser: builder.query<UserPublicKeysResponse, string>({
    query: (email) => ({ url: '/users/lookup', method: 'GET', params: { email } }),
    keepUnusedDataFor: 30,
  }),
  userKeys: builder.query<UserPublicKeysResponse, string>({
    query: (userId) => ({ url: `/users/${encodeURIComponent(userId)}/keys`, method: 'GET' }),
    keepUnusedDataFor: 30,
  }),
  userDeletionPreview: builder.query<UserDeletionPreviewResponse, string>({
    query: (email) => ({ url: '/users/deletion-preview', method: 'GET', params: { email } }),
    keepUnusedDataFor: 0,
  }),
  deleteUser: builder.mutation<void, DeleteUserInput>({
    query: ({ userId, ...body }) => ({
      url: `/users/${encodeURIComponent(userId)}`,
      method: 'DELETE',
      body,
    }),
    invalidatesTags: ['Vaults', 'Families'],
  }),
  settingChecks: builder.query<SettingChecksResponse, void>({
    query: () => ({ url: '/setting-checks', method: 'GET' }),
    keepUnusedDataFor: 0,
  }),
});

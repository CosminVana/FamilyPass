import type { ApiEndpointBuilder } from '../builder';
import type { RotateVaultInput } from '../vaults';

export type AccountKeysResponse = {
  userId: string;
  kdfAlgorithm: 'Argon2id';
  kdfSalt: string;
  kdfMemoryKiB: number;
  kdfIterations: number;
  encryptedAccountKey: string;
  accountKeyVersion: number;
  accountKeyCreatedAt: string;
  masterPasswordVersion: number;
  publicEncryptionKey: string;
  publicSigningKey: string;
  publicKeySignature: string;
  encryptedPrivateEncryptionKey: string;
  encryptedPrivateSigningKey: string;
  encryptedContacts: string | null;
  rowVersion: string;
};

export type MasterPasswordWrapInput = {
  newSalt: string;
  kdfMemoryKiB: number;
  kdfIterations: number;
  encryptedAccountKey: string;
  expectedMasterPasswordVersion: number;
};

export type MasterPasswordVersionResponse = { masterPasswordVersion: number };

export type RotateAccountKeysInput = {
  expectedAccountKeyVersion: number;
  newAuthKey: string;
  newSalt: string;
  kdfMemoryKiB: number;
  kdfIterations: number;
  encryptedAccountKey: string;
  publicEncryptionKey: string;
  publicSigningKey: string;
  publicKeySignature: string;
  encryptedPrivateEncryptionKey: string;
  encryptedPrivateSigningKey: string;
  encryptedContacts: string | null;
  ownVaultKeys: { vaultId: string; keyVersion: number; encryptedVaultKey: string }[];
  vaultRotations: { vaultId: string; rotation: Omit<RotateVaultInput, 'vaultId'> }[];
  rotationPendingVaultIds: string[];
};

export type UpdateContactsInput = {
  encryptedContacts: string;
  expectedRowVersion: string;
};

export type ContactsResponse = {
  encryptedContacts: string | null;
  rowVersion: string;
};

export type ReportActivityInput =
  | { action: 'fingerprintMismatch'; targetUserId: string }
  | {
      action: 'export';
      format: 'encryptedJson' | 'json' | 'csv';
      count: number;
      vaultCount: number;
    };

export type PreferencesResponse = {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
};

export type AccountDetailsResponse = {
  email: string;
  name: string | null;
  emailConfirmed: boolean;
  createdAt: string | null;
  pendingEmail: string | null;
};

export const DEFAULT_PREFERENCES: PreferencesResponse = {
  autoLockMinutes: 15,
  clipboardClearSeconds: 30,
};

export type ChangeLoginPasswordInput = {
  currentPassword: string;
  newPassword: string;
};

export type SessionResponse = {
  id: string;
  deviceName: string | null;
  browser: string | null;
  operatingSystem: string | null;
  createdAt: string;
  lastUsedAt: string;
  isCurrent: boolean;
  isNewDevice: boolean;
};

export type SessionsSummaryResponse = {
  total: number;
  others: number;
  hasNewDevice: boolean;
};

export type DeletionMembershipResponse = {
  vaultId: string;
  vaultType: 'Personal' | 'Shared' | 'Family';
  permission: 'View' | 'Edit' | 'Manage';
  status: 'Invited' | 'PendingKey' | 'Active';
  lastManager: boolean;
  expired: boolean;
};

export type DeletionFamilyResponse = {
  familyId: string;
  name: string;
  otherMemberCount: number;
  vaultCount: number;
};

export type AccountDeletionBlockersResponse = {
  personalVaultId: string | null;
  ownedVaultIds: string[];
  memberships: DeletionMembershipResponse[];
  ownedFamilies: DeletionFamilyResponse[];
  canDelete: boolean;
};

export const endpoints = (builder: ApiEndpointBuilder) => ({
  changeLoginPassword: builder.mutation<void, ChangeLoginPasswordInput>({
    query: (body) => ({ url: '/account/password', method: 'PUT', body }),
    invalidatesTags: ['Sessions'],
  }),
  accountKeys: builder.query<AccountKeysResponse, void>({
    query: () => ({ url: '/account/keys', method: 'GET' }),
    keepUnusedDataFor: 0,
  }),
  preferences: builder.query<PreferencesResponse, void>({
    query: () => ({ url: '/account/preferences', method: 'GET' }),
    providesTags: ['Preferences'],
  }),
  updatePreferences: builder.mutation<PreferencesResponse, PreferencesResponse>({
    query: (body) => ({ url: '/account/preferences', method: 'PUT', body }),
    invalidatesTags: ['Preferences'],
  }),
  accountDetails: builder.query<AccountDetailsResponse, void>({
    query: () => ({ url: '/account', method: 'GET' }),
    providesTags: ['Account'],
  }),
  updateAccount: builder.mutation<AccountDetailsResponse, { name: string | null }>({
    query: (body) => ({ url: '/account', method: 'PUT', body }),
    invalidatesTags: ['Account'],
  }),
  requestEmailChange: builder.mutation<AccountDetailsResponse, { newEmail: string }>({
    query: (body) => ({ url: '/account/email-change', method: 'POST', body }),
    invalidatesTags: ['Account'],
  }),
  confirmEmailChange: builder.mutation<AccountDetailsResponse, { email: string; token: string }>({
    query: (body) => ({ url: '/account/email-change/confirm', method: 'POST', body }),
    invalidatesTags: ['Account'],
  }),
  sessions: builder.query<SessionResponse[], void>({
    query: () => ({ url: '/account/sessions', method: 'GET' }),
    providesTags: ['Sessions'],
    keepUnusedDataFor: 0,
  }),
  sessionsSummary: builder.query<SessionsSummaryResponse, void>({
    query: () => ({ url: '/account/sessions', method: 'GET', params: { summary: true } }),
    providesTags: ['Sessions'],
    keepUnusedDataFor: 0,
  }),
  updateContacts: builder.mutation<ContactsResponse, UpdateContactsInput>({
    query: (body) => ({ url: '/account/contacts', method: 'PUT', body }),
  }),
  reportActivity: builder.mutation<void, ReportActivityInput>({
    query: (body) => ({ url: '/account/activity', method: 'POST', body }),
  }),
  changeMasterPassword: builder.mutation<MasterPasswordVersionResponse, MasterPasswordWrapInput>({
    query: (body) => ({ url: '/account/keys/master-password', method: 'PUT', body }),
  }),
  upgradeKdf: builder.mutation<MasterPasswordVersionResponse, MasterPasswordWrapInput>({
    query: (body) => ({ url: '/account/keys/kdf-upgrade', method: 'PUT', body }),
  }),
  rotateAccountKeys: builder.mutation<{ accountKeyVersion: number }, RotateAccountKeysInput>({
    query: (body) => ({ url: '/account/keys/rotate', method: 'POST', body }),
    invalidatesTags: ['Vaults', 'Sessions'],
  }),
  accountDeletionBlockers: builder.query<AccountDeletionBlockersResponse, void>({
    query: () => ({ url: '/account/deletion-blockers', method: 'GET' }),
    providesTags: ['Vaults', 'Families'],
    keepUnusedDataFor: 0,
  }),
  deleteAccount: builder.mutation<void, void>({
    query: () => ({ url: '/account', method: 'DELETE' }),
  }),
  revokeSession: builder.mutation<void, string>({
    query: (id) => ({ url: `/account/sessions/${encodeURIComponent(id)}`, method: 'DELETE' }),
    invalidatesTags: ['Sessions'],
  }),
  revokeOtherSessions: builder.mutation<void, void>({
    query: () => ({ url: '/account/sessions', method: 'DELETE', params: { except: 'current' } }),
    invalidatesTags: ['Sessions'],
  }),
});

export function contactsConflict(error: unknown): ContactsResponse | undefined {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 409) return;
  const data = 'data' in error ? error.data : undefined;
  if (!data || typeof data !== 'object' || !('result' in data)) return;
  const result = data.result;
  return result && typeof result === 'object' && 'rowVersion' in result
    ? (result as ContactsResponse)
    : undefined;
}

export function deletionBlockers(error: unknown): AccountDeletionBlockersResponse | undefined {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 409) return;
  const data = 'data' in error ? error.data : undefined;
  if (!data || typeof data !== 'object' || !('result' in data)) return;
  const result = data.result;
  return result && typeof result === 'object' && 'memberships' in result
    ? (result as AccountDeletionBlockersResponse)
    : undefined;
}

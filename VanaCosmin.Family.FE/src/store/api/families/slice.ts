import type { ApiEndpointBuilder } from '../builder';
import type { VaultPermissionName } from '../vaults';

export type FamilyRoleName = 'Owner' | 'Admin' | 'Member';

export type FamilyResponse = {
  id: string;
  name: string;
  memberCount: number;
  myRole: FamilyRoleName;
  createdAt: string;
  rowVersion: string;
};

export type PlannedVault = { vaultId: string; permission: VaultPermissionName };

export type CreateFamilyInvitationInput = {
  familyId: string;
  email: string;
  role: Exclude<FamilyRoleName, 'Owner'>;
  plannedVaults: PlannedVault[];
};

export type FamilyInvitationResponse = {
  id: string;
  familyId: string;
  email: string;
  role: FamilyRoleName;
  invitedByUserId: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
  plannedVaults: PlannedVault[];
};

export type FamilyInvitationState = 'Pending' | 'Accepted' | 'Declined' | 'Revoked' | 'Expired';

export type ReceivedFamilyInvitationResponse = {
  id: string;
  familyId: string;
  familyName: string;
  familyMemberCount: number;
  invitedByName: string | null;
  role: FamilyRoleName;
  plannedVaultCount: number;
  expiresAt: string;
  state: FamilyInvitationState;
  emailMatches: boolean;
  emailConfirmed: boolean;
};

export type SentFamilyInvitationResponse = {
  id: string;
  familyId: string;
  acceptedUserId: string;
  acceptedAt: string;
  plannedVaults: PlannedVault[];
};

export type FamilyVaultsResponse = { vaultIds: string[] };

export type FamilyMemberResponse = {
  userId: string;
  email: string | null;
  displayName: string | null;
  role: FamilyRoleName;
  joinedAt: string | null;
  vaultIds: string[];
};

export const endpoints = (builder: ApiEndpointBuilder) => ({
  families: builder.query<FamilyResponse[], void>({
    query: () => ({ url: '/families', method: 'GET' }),
    providesTags: ['Families'],
  }),
  family: builder.query<FamilyResponse, string>({
    query: (familyId) => ({ url: `/families/${familyId}`, method: 'GET' }),
    providesTags: (_result, _error, familyId) => [{ type: 'Families', id: familyId }],
  }),
  createFamily: builder.mutation<FamilyResponse, { name: string }>({
    query: (body) => ({ url: '/families', method: 'POST', body }),
    invalidatesTags: ['Families'],
  }),
  familyInvitations: builder.query<FamilyInvitationResponse[], string>({
    query: (familyId) => ({ url: `/families/${familyId}/invitations`, method: 'GET' }),
    providesTags: ['FamilyInvitations'],
  }),
  createFamilyInvitation: builder.mutation<FamilyInvitationResponse, CreateFamilyInvitationInput>({
    query: ({ familyId, ...body }) => ({
      url: `/families/${familyId}/invitations`,
      method: 'POST',
      body,
    }),
    invalidatesTags: ['FamilyInvitations'],
  }),
  revokeFamilyInvitation: builder.mutation<void, { familyId: string; invitationId: string }>({
    query: ({ familyId, invitationId }) => ({
      url: `/families/${familyId}/invitations/${invitationId}`,
      method: 'DELETE',
    }),
    invalidatesTags: ['FamilyInvitations'],
  }),
  myFamilyInvitations: builder.query<ReceivedFamilyInvitationResponse[], void>({
    query: () => ({ url: '/families/invitations', method: 'GET', params: { status: 'pending' } }),
    providesTags: ['FamilyInvitations'],
  }),
  familyInvitationPreview: builder.query<ReceivedFamilyInvitationResponse, string>({
    query: (token) => ({ url: '/families/invitations/preview', method: 'GET', params: { token } }),
    keepUnusedDataFor: 0,
    providesTags: ['FamilyInvitations'],
  }),
  sentFamilyInvitations: builder.query<SentFamilyInvitationResponse[], void>({
    query: () => ({ url: '/families/invitations/sent', method: 'GET' }),
    keepUnusedDataFor: 0,
  }),
  familyMembers: builder.query<FamilyMemberResponse[], string>({
    query: (familyId) => ({ url: `/families/${familyId}/members`, method: 'GET' }),
    providesTags: (_result, _error, familyId) => [{ type: 'FamilyMembers', id: familyId }],
  }),
  updateFamilyMember: builder.mutation<
    void,
    { familyId: string; userId: string; role: Exclude<FamilyRoleName, 'Owner'> }
  >({
    query: ({ familyId, userId, role }) => ({
      url: `/families/${familyId}/members/${userId}`,
      method: 'PUT',
      body: { role },
    }),
    invalidatesTags: (_result, _error, { familyId }) => [{ type: 'FamilyMembers', id: familyId }],
  }),
  removeFamilyMember: builder.mutation<
    { vaultIds: string[] },
    { familyId: string; userId: string }
  >({
    query: ({ familyId, userId }) => ({
      url: `/families/${familyId}/members/${userId}`,
      method: 'DELETE',
    }),
    invalidatesTags: (_result, _error, { familyId }) => [
      { type: 'FamilyMembers', id: familyId },
      'Families',
      'Vaults',
    ],
  }),
  transferFamilyOwnership: builder.mutation<void, { familyId: string; newOwnerId: string }>({
    query: ({ familyId, newOwnerId }) => ({
      url: `/families/${familyId}/transfer-ownership`,
      method: 'POST',
      body: { newOwnerId },
    }),
    invalidatesTags: (_result, _error, { familyId }) => [
      { type: 'FamilyMembers', id: familyId },
      'Families',
    ],
  }),
  updateFamily: builder.mutation<
    FamilyResponse,
    { familyId: string; name: string; rowVersion: string }
  >({
    query: ({ familyId, name, rowVersion }) => ({
      url: `/families/${familyId}`,
      method: 'PUT',
      body: { name, rowVersion },
    }),
    invalidatesTags: ['Families'],
  }),
  deleteFamily: builder.mutation<void, string>({
    query: (familyId) => ({ url: `/families/${familyId}`, method: 'DELETE' }),
    invalidatesTags: ['Families', 'FamilyInvitations'],
  }),
  leaveFamily: builder.mutation<FamilyVaultsResponse, string>({
    query: (familyId) => ({ url: `/families/${familyId}/members/me`, method: 'DELETE' }),
    invalidatesTags: ['Families', 'Vaults'],
  }),
  answerFamilyInvitation: builder.mutation<void, { invitationId: string; accept: boolean }>({
    query: ({ invitationId, accept }) => ({
      url: `/families/invitations/${invitationId}/${accept ? 'accept' : 'decline'}`,
      method: 'POST',
    }),
    invalidatesTags: ['FamilyInvitations', 'Families'],
  }),
});

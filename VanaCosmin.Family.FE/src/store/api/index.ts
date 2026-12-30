export type {
  AccountActivityType,
  ActivityEntryResponse,
  ActivityPageResponse,
  FamilyActivityType,
} from './activity';
export { endpoints as activityEndpoints } from './activity';
import { type SerializedError } from '@reduxjs/toolkit';
import { type FetchBaseQueryError } from '@reduxjs/toolkit/query';

export type {
  AccountDeletionBlockersResponse,
  AccountDetailsResponse,
  AccountKeysResponse,
  ChangeLoginPasswordInput,
  ContactsResponse,
  DeletionFamilyResponse,
  DeletionMembershipResponse,
  MasterPasswordVersionResponse,
  MasterPasswordWrapInput,
  PreferencesResponse,
  ReportActivityInput,
  RotateAccountKeysInput,
  SessionResponse,
  SessionsSummaryResponse,
  UpdateContactsInput,
} from './account';
export {
  endpoints as accountEndpoints,
  contactsConflict,
  DEFAULT_PREFERENCES,
  deletionBlockers,
} from './account';
export type {
  ConfirmEmailInput,
  LoginResponse,
  RegistrationInput,
  ResetPasswordInput,
  UserAccount,
} from './auth';
export { endpoints as authEndpoints } from './auth';
export type {
  CreateFamilyInvitationInput,
  FamilyInvitationResponse,
  FamilyInvitationState,
  FamilyMemberResponse,
  FamilyResponse,
  FamilyRoleName,
  FamilyVaultsResponse,
  PlannedVault,
  ReceivedFamilyInvitationResponse,
  SentFamilyInvitationResponse,
} from './families';
export { endpoints as familyEndpoints } from './families';
export type {
  AllFoldersArg,
  CreateFolderInput,
  FolderRef,
  FolderResponse,
  UpdateFolderInput,
} from './folders';
export { folderConflict, endpoints as folderEndpoints } from './folders';
export type {
  AllItemsArg,
  AllItemsResponse,
  CreateItemInput,
  ItemRef,
  ItemResponse,
  ItemRevisionResponse,
  ItemRevisionsArg,
  ItemsArg,
  MoveItemInput,
  SetItemFavoriteInput,
  UpdateItemInput,
} from './items';
export { itemConflict, endpoints as itemEndpoints } from './items';
export type {
  DeleteUserInput,
  FamilyHandOverResponse,
  NewFamilyOwner,
  PersonResponse,
  SettingChecksResponse,
  UserDeletionPreviewResponse,
  UserPublicKeysResponse,
  VaultInUseResponse,
} from './users';
export { endpoints as userEndpoints } from './users';
export type {
  ConfirmVaultMemberInput,
  CreateVaultInput,
  InviteVaultMemberInput,
  LeaveVaultInput,
  RemoveVaultMemberInput,
  RotateVaultInput,
  UpdateOwnVaultKeyInput,
  UpdateVaultMemberInput,
  UpdateVaultMetadataInput,
  UpdateVaultRosterInput,
  VaultMemberResponse,
  VaultMembershipResponse,
  VaultMemberStatus,
  VaultPermissionName,
  VaultResponse,
  VaultRosterInput,
  VaultRotationSnapshotResponse,
} from './vaults';
export {
  findVault,
  vaultConflict,
  endpoints as vaultEndpoints,
  vaultsWithAnotherKey,
} from './vaults';

type ApiSuccessResponse<TExpectedResponse> = {
  data: TExpectedResponse;
  error?: undefined;
};

type ApiErrorResponse = {
  data?: undefined;
  error: FetchBaseQueryError | SerializedError;
};

type BadRequestErrorResponse = {
  isValid: boolean;
  errors: Record<string, string[]>;
};

export const isApiError = <TExpectedResponse>(
  respData: ApiSuccessResponse<TExpectedResponse> | ApiErrorResponse,
): respData is ApiErrorResponse => !!respData.error;

export const isBadRequest = (errData: unknown): errData is BadRequestErrorResponse =>
  !!errData && typeof errData === 'object' && 'errors' in errData;

export const isTooManyRequests = (error: unknown) =>
  typeof error === 'object' && error !== null && 'status' in error && error.status === 429;

export function commandErrors(error: unknown): Record<string, string[]> | undefined {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 400) return;
  const data = 'data' in error ? error.data : undefined;
  return isBadRequest(data) ? data.errors : undefined;
}

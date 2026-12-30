import {
  combineReducers,
  configureStore,
  type ThunkAction,
  type ThunkDispatch,
  type UnknownAction,
} from '@reduxjs/toolkit';
import { createApi } from '@reduxjs/toolkit/query/react';
import { useDispatch, useSelector } from 'react-redux';

import { keyRing } from '~/crypto';
import { wipeSessionSecrets } from '~/security/sessionSecrets';

import {
  accountEndpoints,
  activityEndpoints,
  authEndpoints,
  familyEndpoints,
  folderEndpoints,
  itemEndpoints,
  userEndpoints,
  vaultEndpoints,
  vaultsWithAnotherKey,
} from './api';
import { authMiddleware, authSlice, forgetSession, resetAuth, settleStepUp } from './auth';
import { baseQueryWithReauth } from './baseQuery';

export const api = createApi({
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'Account',
    'Preferences',
    'Sessions',
    'Items',
    'Folders',
    'Vaults',
    'VaultMembers',
    'Families',
    'FamilyInvitations',
    'FamilyMembers',
  ],
  endpoints: () => ({}),
})
  .injectEndpoints({ endpoints: authEndpoints })
  .injectEndpoints({ endpoints: accountEndpoints })
  .injectEndpoints({ endpoints: vaultEndpoints })
  .injectEndpoints({ endpoints: itemEndpoints })
  .injectEndpoints({ endpoints: folderEndpoints })
  .injectEndpoints({ endpoints: userEndpoints })
  .injectEndpoints({ endpoints: familyEndpoints })
  .injectEndpoints({ endpoints: activityEndpoints });

authMiddleware.startListening({
  actionCreator: resetAuth,
  effect: (_, listenerApi) => {
    forgetSession();
    settleStepUp(false);
    keyRing.lock();
    wipeSessionSecrets();
    listenerApi.dispatch(api.util.resetApiState());
  },
});

const rootReducer = combineReducers({
  [api.reducerPath]: api.reducer,
  auth: authSlice.reducer,
});

authMiddleware.startListening({
  matcher: api.endpoints.vaults.matchFulfilled,
  effect: ({ payload }, listenerApi) => {
    const before = api.endpoints.vaults.select()(listenerApi.getOriginalState() as RootState).data;
    const changed = vaultsWithAnotherKey(before, payload);
    if (changed.length > 0)
      listenerApi.dispatch(
        api.util.invalidateTags(
          changed.flatMap((id) => [
            { type: 'Items' as const, id },
            { type: 'Folders' as const, id },
          ]),
        ),
      );
  },
});

export const setupStore = (preloadedState?: Partial<RootState>) =>
  configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().prepend(authMiddleware.middleware).concat(api.middleware),
    preloadedState,
  });

export const store = setupStore();

export type RootState = ReturnType<typeof rootReducer>;
export type ThunkResult<R> = ThunkAction<R, RootState, unknown, UnknownAction>;
export type AppDispatch = ThunkDispatch<RootState, void, UnknownAction>;
export type AppStore = typeof store;

export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppStateSelector = <StoreFragment>(
  selector: (state: RootState) => StoreFragment,
  equalityFn?: (left: StoreFragment, right: StoreFragment) => boolean,
) => useSelector<RootState, StoreFragment>(selector, equalityFn);

export const {
  useChangeLoginPasswordMutation,
  useConfirmEmailMutation,
  useForgotPasswordMutation,
  useLoginMutation,
  useRegisterMutation,
  useResendEmailConfirmationMutation,
  useResetPasswordMutation,
  useStepUpMutation,
  useAccountQuery,
  useLazyAccountKeysQuery,
  useAccountDeletionBlockersQuery,
  useDeleteAccountMutation,
  useLazyVaultsQuery,
  useVaultsQuery,
  useVaultMembersQuery,
  useCreateVaultMutation,
  useUpdateVaultMetadataMutation,
  useDeleteVaultMutation,
  useInviteVaultMemberMutation,
  useRemoveVaultMemberMutation,
  useUpdateVaultMemberMutation,
  useRotateVaultMutation,
  useAcceptVaultInvitationMutation,
  useLeaveVaultMutation,
  useConfirmVaultMemberMutation,
  useUpdateOwnVaultKeyMutation,
  useAllItemsQuery,
  useItemsQuery,
  useItemQuery,
  useItemRevisionsQuery,
  useCreateItemMutation,
  useMoveItemMutation,
  useUpdateItemMutation,
  useTrashItemMutation,
  useRestoreItemMutation,
  usePurgeItemMutation,
  useEmptyTrashMutation,
  useSetItemFavoriteMutation,
  useAllFoldersQuery,
  useCreateFolderMutation,
  useUpdateFolderMutation,
  useDeleteFolderMutation,
  usePreferencesQuery,
  useUpdatePreferencesMutation,
  useAccountDetailsQuery,
  useUpdateAccountMutation,
  useRequestEmailChangeMutation,
  useConfirmEmailChangeMutation,
  useChangeMasterPasswordMutation,
  useUpgradeKdfMutation,
  useRotateAccountKeysMutation,
  useAccountKeysQuery,
  useSessionsQuery,
  useSessionsSummaryQuery,
  useRevokeSessionMutation,
  useRevokeOtherSessionsMutation,
  useUpdateContactsMutation,
  useReportActivityMutation,
  useLazyAccountActivityQuery,
  useLazyFamilyActivityQuery,
  useFamiliesQuery,
  useFamilyQuery,
  useCreateFamilyMutation,
  useFamilyInvitationsQuery,
  useCreateFamilyInvitationMutation,
  useRevokeFamilyInvitationMutation,
  useMyFamilyInvitationsQuery,
  useFamilyInvitationPreviewQuery,
  useSentFamilyInvitationsQuery,
  useAnswerFamilyInvitationMutation,
  useFamilyMembersQuery,
  useUpdateFamilyMemberMutation,
  useRemoveFamilyMemberMutation,
  useTransferFamilyOwnershipMutation,
  useUpdateFamilyMutation,
  useDeleteFamilyMutation,
  useLeaveFamilyMutation,
  useLazyUserDeletionPreviewQuery,
  useDeleteUserMutation,
  useLazySettingChecksQuery,
} = api;

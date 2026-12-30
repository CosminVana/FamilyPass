import { CircularProgress, Stack } from '@mui/material';
import { type ReactElement, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes } from 'react-router';

import { AppShell } from './features/AppShell';
import { RegistrationFlow } from './features/Registration';
import { PublicRoute, SignedInRoute, UnlockedRoute } from './features/RouteGuards';
import { VaultDataLayout } from './features/VaultData';
import { DEFAULT_RETURN_TO } from './hooks/useReturnTo';
import { Account } from './scenes/Account';
import { Administration } from './scenes/Administration';
import { ChangeLoginPassword } from './scenes/ChangeLoginPassword';
import { ChangeMasterPassword } from './scenes/ChangeMasterPassword';
import { CheckInbox, ConfirmEmail } from './scenes/ConfirmEmail';
import { ConfirmEmailChange } from './scenes/ConfirmEmailChange';
import { CreateMasterPassword } from './scenes/CreateMasterPassword';
import { DeleteAccount } from './scenes/DeleteAccount';
import { Devices } from './scenes/Devices';
import { EditItem } from './scenes/EditItem';
import { EncryptionKeys } from './scenes/EncryptionKeys';
import { Export } from './scenes/Export';
import { Families } from './scenes/Families';
import { Family } from './scenes/Family';
import { FamilyActivity } from './scenes/FamilyActivity';
import { FamilyInvitation } from './scenes/FamilyInvitation';
import { FamilyInvite } from './scenes/FamilyInvite';
import { FamilyMembers } from './scenes/FamilyMembers';
import { FamilySettings } from './scenes/FamilySettings';
import { ForgotMasterPassword } from './scenes/ForgotMasterPassword';
import { ForgotPassword } from './scenes/ForgotPassword';
import { Generator } from './scenes/Generator';
import { ItemHistoryScene } from './scenes/ItemHistory';
import { Items } from './scenes/Items';
import { KeyChanged } from './scenes/KeyChanged';
import { Login } from './scenes/Login';
import { NewFamily } from './scenes/NewFamily';
import { NewVault } from './scenes/NewVault';
import { Placeholder } from './scenes/Placeholder';
import { PrivacyPolicy } from './scenes/PrivacyPolicy';
import { PublicPlaceholder } from './scenes/PublicPlaceholder';
import { Register } from './scenes/Register';
import { RemovalReport } from './scenes/RemovalReport';
import { ResetPassword } from './scenes/ResetPassword';
import { SecurityActivity } from './scenes/SecurityActivity';
import { Settings } from './scenes/Settings';
import { ShareItem } from './scenes/ShareItem';
import { TermsOfUse } from './scenes/TermsOfUse';
import { Trash } from './scenes/Trash';
import { Unlock } from './scenes/Unlock';
import { Vault } from './scenes/Vault';
import { VaultInvite } from './scenes/VaultInvite';
import { Vaults } from './scenes/Vaults';
import { VerifyKey } from './scenes/VerifyKey';
import { restoreSession, useAppDispatch, useAppStateSelector } from './store';

type Screen = {
  path: string;
  screen: string;
  title: string;
  backTo?: string;
  element?: ReactElement;
};

const UNLOCKED_SCREENS: Screen[] = [
  {
    path: '/items/new',
    screen: 'V4',
    title: 'screenNewItem',
    backTo: '/items',
    element: <EditItem />,
  },
  {
    path: '/items/trash',
    screen: 'V7',
    title: 'screenTrash',
    backTo: '/items',
    element: <Trash />,
  },
  {
    path: '/items/:itemId/edit',
    screen: 'V4',
    title: 'screenEditItem',
    backTo: '/items/:itemId',
    element: <EditItem />,
  },
  {
    path: '/items/:itemId/history',
    screen: 'V6',
    title: 'screenItemHistory',
    backTo: '/items/:itemId',
    element: <ItemHistoryScene />,
  },
  {
    path: '/items/:itemId/share',
    screen: 'S4',
    title: 'screenShareItem',
    backTo: '/items/:itemId',
    element: <ShareItem />,
  },
  { path: '/generator', screen: 'V5', title: 'screenGenerator', element: <Generator /> },
  { path: '/vaults', screen: 'S1', title: 'screenVaults', element: <Vaults /> },
  {
    path: '/vaults/new',
    screen: 'S3',
    title: 'screenNewVault',
    backTo: '/vaults',
    element: <NewVault />,
  },
  {
    path: '/vaults/:vaultId',
    screen: 'S2',
    title: 'screenVault',
    backTo: '/vaults',
    element: <Vault />,
  },
  {
    path: '/vaults/:vaultId/invite',
    screen: 'S5',
    title: 'screenVaultInvite',
    backTo: '/vaults/:vaultId',
    element: <VaultInvite />,
  },
  {
    path: '/vaults/:vaultId/removed/:userId',
    screen: 'S8',
    title: 'screenRemovalReport',
    backTo: '/vaults/:vaultId',
    element: <RemovalReport />,
  },
  {
    path: '/people/:userId/verify',
    screen: 'S6',
    title: 'screenVerifyKey',
    backTo: '/vaults',
    element: <VerifyKey />,
  },
  {
    path: '/people/:userId/key-changed',
    screen: 'S7',
    title: 'screenKeyChanged',
    backTo: '/vaults',
    element: <KeyChanged />,
  },
  { path: '/families', screen: 'F1', title: 'screenFamilies', element: <Families /> },
  {
    path: '/families/new',
    screen: 'F2',
    title: 'screenNewFamily',
    backTo: '/families',
    element: <NewFamily />,
  },
  {
    path: '/families/:familyId',
    screen: 'F3',
    title: 'screenFamily',
    backTo: '/families',
    element: <Family />,
  },
  {
    path: '/families/:familyId/members',
    screen: 'F4',
    title: 'screenFamilyMembers',
    backTo: '/families/:familyId',
    element: <FamilyMembers />,
  },
  {
    path: '/families/:familyId/invite',
    screen: 'F5',
    title: 'screenFamilyInvite',
    backTo: '/families/:familyId',
    element: <FamilyInvite />,
  },
  {
    path: '/families/:familyId/activity',
    screen: 'F7',
    title: 'screenFamilyActivity',
    backTo: '/families/:familyId',
    element: <FamilyActivity />,
  },
  {
    path: '/families/:familyId/settings',
    screen: 'F8',
    title: 'screenFamilySettings',
    backTo: '/families/:familyId',
    element: <FamilySettings />,
  },
  { path: '/settings', screen: 'P1', title: 'screenSettings', element: <Settings /> },
  {
    path: '/settings/account',
    screen: 'P2',
    title: 'screenAccount',
    backTo: '/settings',
    element: <Account />,
  },
  {
    path: '/settings/account/confirm-email',
    screen: 'P2',
    title: 'screenConfirmEmailChange',
    backTo: '/settings/account',
    element: <ConfirmEmailChange />,
  },
  {
    path: '/settings/master-password',
    screen: 'P3',
    title: 'screenChangeMasterPassword',
    backTo: '/settings',
    element: <ChangeMasterPassword />,
  },
  {
    path: '/settings/devices',
    screen: 'P5',
    title: 'screenDevices',
    backTo: '/settings',
    element: <Devices />,
  },
  {
    path: '/settings/activity',
    screen: 'P6',
    title: 'screenSecurityActivity',
    backTo: '/settings',
    element: <SecurityActivity />,
  },
  {
    path: '/settings/keys',
    screen: 'P7',
    title: 'screenEncryptionKeys',
    backTo: '/settings',
    element: <EncryptionKeys />,
  },
  {
    path: '/settings/export',
    screen: 'P8',
    title: 'screenExport',
    backTo: '/settings',
    element: <Export />,
  },
  {
    path: '/settings/delete-account',
    screen: 'P9',
    title: 'screenDeleteAccount',
    backTo: '/settings',
    element: <DeleteAccount />,
  },
  {
    path: '/settings/administration',
    screen: 'P10',
    title: 'screenAdministration',
    backTo: '/settings',
    element: <Administration />,
  },
];

const OPEN_SCREENS: Screen[] = [
  {
    path: '/families/invitations',
    screen: 'F9',
    title: 'screenFamilyInvitation',
    element: <FamilyInvitation />,
  },
];

const publicPlaceholder = ({ path, screen, title, backTo, element }: Screen) => (
  <Route
    key={path}
    path={path}
    element={element ?? <PublicPlaceholder screen={screen} title={title} backTo={backTo} />}
  />
);

export const AppRoutes = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const status = useAppStateSelector((state) => state.auth.status);

  useEffect(() => {
    if (status === 'unknown') {
      void dispatch(restoreSession());
    }
  }, [dispatch, status]);

  if (status === 'unknown') {
    return (
      <Stack sx={{ minHeight: '100dvh' }} alignItems="center" justifyContent="center">
        <CircularProgress aria-label={t('loading')} />
      </Stack>
    );
  }

  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<RegistrationFlow />}>
          <Route index element={<Register />} />
          <Route path="master-password" element={<CreateMasterPassword />} />
        </Route>
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>

      <Route element={<PublicRoute allowSignedIn />}>
        {OPEN_SCREENS.map(publicPlaceholder)}
        <Route path="/register/confirm-email" element={<CheckInbox />} />
        <Route path="/confirm-email" element={<ConfirmEmail />} />
        <Route path="/forgot-master-password" element={<ForgotMasterPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfUse />} />
      </Route>

      <Route element={<SignedInRoute leaveWhenUnlocked />}>
        <Route path="/unlock" element={<Unlock />} />
      </Route>
      <Route element={<SignedInRoute />}>
        <Route path="/unlock/change-login-password" element={<ChangeLoginPassword />} />
      </Route>

      <Route element={<UnlockedRoute />}>
        <Route element={<VaultDataLayout />}>
          <Route element={<AppShell />}>
            <Route index element={<Navigate replace to={DEFAULT_RETURN_TO} />} />
            <Route path="/items" element={<Items />}>
              <Route path=":itemId" element={null} />
            </Route>
            {UNLOCKED_SCREENS.map(({ path, screen, title, backTo, element }) => (
              <Route
                key={path}
                path={path}
                element={element ?? <Placeholder screen={screen} title={title} backTo={backTo} />}
              />
            ))}
            <Route path="*" element={<Navigate replace to={DEFAULT_RETURN_TO} />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
};

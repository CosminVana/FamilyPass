import { Alert, Skeleton, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';

import {
  DeleteUserSection,
  isGlobalAdministrator,
  SettingChecksSection,
} from '~/features/Administration';
import { AppPage } from '~/features/AppShell';
import { useAccountQuery } from '~/store';

export const Administration = () => {
  const { t } = useTranslation();
  const { data: account, isError } = useAccountQuery();

  if (account && !isGlobalAdministrator(account)) return <Navigate replace to="/settings" />;

  return (
    <AppPage title={t('screenAdministration')} backTo="/settings">
      <Stack spacing={4} sx={{ maxWidth: 720, mx: 'auto' }}>
        {account && (
          <>
            <DeleteUserSection />
            <SettingChecksSection />
          </>
        )}
        {!account && isError && <Alert severity="error">{t('adminLoadFailed')}</Alert>}
        {!account && !isError && (
          <Skeleton variant="rounded" height={240} aria-label={t('loading')} />
        )}
      </Stack>
    </AppPage>
  );
};

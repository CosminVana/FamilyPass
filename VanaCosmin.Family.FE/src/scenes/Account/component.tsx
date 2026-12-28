import { Alert, Box, Button, Paper, Skeleton, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { EmailForm, LoginPasswordForm, NameForm } from '~/features/AccountForms';
import { AppPage } from '~/features/AppShell';
import { useAccountDetailsQuery } from '~/store';

const Section = ({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) => (
  <Box component="section" aria-labelledby={id}>
    <Typography id={id} component="h2" variant="h6" sx={{ mb: 1.5 }}>
      {title}
    </Typography>
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      {children}
    </Paper>
  </Box>
);

export const Account = () => {
  const { t } = useTranslation();
  const { data: account, isLoading, isError, refetch } = useAccountDetailsQuery();

  const body = () => {
    if (isLoading)
      return (
        <Box aria-busy="true" aria-label={t('accountLoading')}>
          <Skeleton height={120} />
          <Skeleton height={120} />
        </Box>
      );
    if (isError || !account)
      return (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>
              {t('tryAgain')}
            </Button>
          }
        >
          {t('accountLoadFailed')}
        </Alert>
      );
    return (
      <Stack spacing={3}>
        <Section id="account-name" title={t('accountName')}>
          <NameForm key={account.name ?? ''} account={account} />
        </Section>
        <Section id="account-email" title={t('accountEmail')}>
          <EmailForm account={account} />
        </Section>
        <Section id="account-login-password" title={t('accountLoginPassword')}>
          <LoginPasswordForm />
        </Section>
      </Stack>
    );
  };

  return (
    <AppPage title={t('screenAccount')} backTo="/settings">
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>{body()}</Box>
    </AppPage>
  );
};

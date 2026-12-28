import { MarkEmailReadOutlined } from '@mui/icons-material';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { AuthLayout } from '~/features/AuthLayout';
import { ResendConfirmation } from '~/features/EmailConfirmation';

export type CheckInboxState = { email?: string } | null;

export const CheckInbox = () => {
  const { t } = useTranslation();
  const email = (useLocation().state as CheckInboxState)?.email;

  return (
    <AuthLayout asideTitle={t('confirmEmailAsideTitle')} asideText={t('confirmEmailAsideText')}>
      <Stack spacing={2.5}>
        <div>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 3 }}>
            <MarkEmailReadOutlined color="primary" aria-hidden="true" />
            <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
              {t('checkInboxTitle')}
            </Typography>
          </Stack>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {email ? t('checkInboxLead', { email }) : t('checkInboxLeadUnknown')}
          </Typography>
        </div>

        <Alert severity="info">{t('checkInboxNote')}</Alert>

        <ResendConfirmation email={email} waitFirst={!!email} />

        <Button component={Link} to="/login" variant="text" size="large" fullWidth>
          {t('goToSignIn')}
        </Button>
      </Stack>
    </AuthLayout>
  );
};

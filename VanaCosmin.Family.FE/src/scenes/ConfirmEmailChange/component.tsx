import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { AppButton } from '~/components/AppButton';
import { AppPage } from '~/features/AppShell';
import { useConfirmEmailChangeMutation } from '~/store';

type State = 'ready' | 'busy' | 'done' | 'invalid' | 'failed';

export const ConfirmEmailChange = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const email = searchParams.get('email') ?? '';
  const token = searchParams.get('token') ?? '';
  const [confirm] = useConfirmEmailChangeMutation();
  const [state, setState] = useState<State>(email && token ? 'ready' : 'invalid');

  const submit = async () => {
    setState('busy');
    const result = await confirm({ email, token });
    if (!result.error) setState('done');
    else
      setState(
        typeof result.error === 'object' && 'status' in result.error && result.error.status === 400
          ? 'invalid'
          : 'failed',
      );
  };

  return (
    <AppPage title={t('screenConfirmEmailChange')} backTo="/settings/account">
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            {state === 'done' ? (
              <Alert severity="success">{t('confirmEmailChangeDone', { email })}</Alert>
            ) : state === 'invalid' ? (
              <Alert severity="error">{t('confirmEmailChangeInvalid')}</Alert>
            ) : (
              <>
                <Typography>{t('confirmEmailChangeText', { email })}</Typography>
                {state === 'failed' && (
                  <Alert severity="error">{t('confirmEmailChangeFailed')}</Alert>
                )}
              </>
            )}
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button component={Link} to="/settings/account">
                {t('confirmEmailChangeBack')}
              </Button>
              {(state === 'ready' || state === 'busy' || state === 'failed') && (
                <AppButton onClick={() => void submit()} disabled={state === 'busy'}>
                  {t('confirmEmailChangeConfirm')}
                </AppButton>
              )}
            </Stack>
          </Stack>
        </Paper>
      </Box>
    </AppPage>
  );
};

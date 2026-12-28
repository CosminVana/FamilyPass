import { ErrorOutlineRounded } from '@mui/icons-material';
import { Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  ready: Promise<unknown>;
  children: ReactNode;
};

type State = 'loading' | 'ready' | 'failed';

export const StartupGate = ({ ready, children }: Props) => {
  const { t } = useTranslation();
  const [state, setState] = useState<State>('loading');

  useEffect(() => {
    let active = true;
    ready.then(
      () => active && setState('ready'),
      (error: unknown) => {
        console.error('Start-up failed', error);
        if (active) setState('failed');
      },
    );
    return () => {
      active = false;
    };
  }, [ready]);

  if (state === 'ready') return children;

  if (state === 'loading') {
    return (
      <Stack sx={{ minHeight: '100dvh' }} alignItems="center" justifyContent="center">
        <CircularProgress aria-label={t('loading')} />
      </Stack>
    );
  }

  return (
    <Stack
      component="main"
      role="alert"
      sx={{ minHeight: '100dvh', px: 2 }}
      alignItems="center"
      justifyContent="center"
      textAlign="center"
      spacing={2}
    >
      <Box
        aria-hidden="true"
        sx={(theme) => ({
          display: 'grid',
          placeItems: 'center',
          width: 64,
          height: 64,
          borderRadius: '20px',
          bgcolor: theme.palette.tint.error50,
          color: theme.palette.error.main,
        })}
      >
        <ErrorOutlineRounded sx={{ fontSize: 34 }} />
      </Box>
      <Typography variant="h5" component="h1">
        {t('startupErrorTitle')}
      </Typography>
      <Typography color="text.secondary" sx={{ maxWidth: '48ch' }}>
        {t('startupErrorText')}
      </Typography>
      <Button variant="contained" onClick={() => window.location.reload()}>
        {t('reload')}
      </Button>
    </Stack>
  );
};

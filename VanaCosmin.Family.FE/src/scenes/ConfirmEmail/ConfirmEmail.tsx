import { CheckCircleOutlineRounded, ErrorOutlineRounded } from '@mui/icons-material';
import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { AuthLayout } from '~/features/AuthLayout';
import {
  type ConfirmEmailResult,
  ResendConfirmation,
  useConfirmEmail,
} from '~/features/EmailConfirmation';
import { useAppStateSelector } from '~/store';

type Outcome = 'confirming' | ConfirmEmailResult['status'];

const PROBLEM_TEXT = {
  tooManyRequests: 'signInTooManyRequests',
  failed: 'confirmEmailFailed',
} as const;

export const ConfirmEmail = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const userId = searchParams.get('userId');
  const token = searchParams.get('token');
  const confirmEmail = useConfirmEmail();
  const signedIn = useAppStateSelector((state) => state.auth.status === 'signedIn');
  const [outcome, setOutcome] = useState<Outcome>(userId && token ? 'confirming' : 'invalidLink');
  const requested = useRef(false);

  const attempt = () => {
    if (userId && token)
      void confirmEmail(userId, token).then((result) => setOutcome(result.status));
  };

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    attempt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthLayout asideTitle={t('confirmEmailAsideTitle')} asideText={t('confirmEmailAsideText')}>
      <Stack spacing={2.5} aria-live="polite">
        {outcome === 'confirming' && (
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 3 }}>
            <CircularProgress size={22} aria-hidden="true" />
            <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
              {t('confirmingEmail')}
            </Typography>
          </Stack>
        )}

        {outcome === 'confirmed' && (
          <>
            <div>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 3 }}>
                <CheckCircleOutlineRounded color="success" aria-hidden="true" />
                <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
                  {t('emailConfirmedTitle')}
                </Typography>
              </Stack>
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                {t('emailConfirmedText')}
              </Typography>
            </div>
            <Button
              component={Link}
              to={signedIn ? '/items' : '/login'}
              replace
              variant="contained"
              size="large"
              fullWidth
            >
              {signedIn ? t('continue') : t('signIn')}
            </Button>
          </>
        )}

        {outcome === 'invalidLink' && (
          <>
            <div>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 3 }}>
                <ErrorOutlineRounded color="warning" aria-hidden="true" />
                <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
                  {t('confirmLinkInvalidTitle')}
                </Typography>
              </Stack>
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                {t('confirmLinkInvalidText')}
              </Typography>
            </div>
            <ResendConfirmation />
            <Button component={Link} to="/login" variant="text" size="large" fullWidth>
              {t('goToSignIn')}
            </Button>
          </>
        )}

        {(outcome === 'tooManyRequests' || outcome === 'failed') && (
          <>
            <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
              {t('screenConfirmEmail')}
            </Typography>
            <Alert severity="error">{t(PROBLEM_TEXT[outcome])}</Alert>
            <Button
              variant="contained"
              size="large"
              fullWidth
              onClick={() => {
                setOutcome('confirming');
                attempt();
              }}
            >
              {t('tryAgain')}
            </Button>
          </>
        )}
      </Stack>
    </AuthLayout>
  );
};

import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircleOutlineRounded, ErrorOutlineRounded } from '@mui/icons-material';
import { Alert, Button, CircularProgress, Link, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import { AuthLayout } from '~/features/AuthLayout';
import {
  type ConfirmEmailResult,
  ResendConfirmation,
  useConfirmEmail,
} from '~/features/EmailConfirmation';
import { useLinkValues } from '~/hooks/useLinkValues';
import { useAppStateSelector } from '~/store';

const confirmSchema = z.object({
  loginPassword: z.string().min(1, 'loginPasswordRequired'),
});

type ConfirmFormData = z.infer<typeof confirmSchema>;

type Problem = Exclude<ConfirmEmailResult['status'], 'confirmed' | 'invalidLink'>;

const PROBLEM_TEXT: Record<Problem, string> = {
  wrongPassword: 'confirmEmailWrongPassword',
  lockedOut: 'signInLockedOut',
  tooManyRequests: 'signInTooManyRequests',
  failed: 'confirmEmailFailed',
};

const Confirmed = () => {
  const { t } = useTranslation();
  const signedIn = useAppStateSelector((state) => state.auth.status === 'signedIn');

  return (
    <Stack spacing={2.5} aria-live="polite">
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
        component={RouterLink}
        to={signedIn ? '/items' : '/login'}
        replace
        variant="contained"
        size="large"
        fullWidth
      >
        {signedIn ? t('continue') : t('signIn')}
      </Button>
    </Stack>
  );
};

const InvalidLink = ({ missing }: { missing: boolean }) => {
  const { t } = useTranslation();

  return (
    <Stack spacing={2.5} aria-live="polite">
      <div>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 3 }}>
          <ErrorOutlineRounded color="warning" aria-hidden="true" />
          <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
            {t(missing ? 'linkMissingTitle' : 'confirmLinkInvalidTitle')}
          </Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          {t(missing ? 'linkMissingText' : 'confirmLinkInvalidText')}
        </Typography>
      </div>
      <ResendConfirmation />
      <Button component={RouterLink} to="/login" variant="text" size="large" fullWidth>
        {t('goToSignIn')}
      </Button>
    </Stack>
  );
};

type ConfirmEmailFormProps = { userId?: string; token?: string };

const ConfirmEmailForm = ({ userId, token }: ConfirmEmailFormProps) => {
  const { t } = useTranslation();
  const confirmEmail = useConfirmEmail();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ConfirmEmailResult['status']>();

  const { control, handleSubmit, resetField } = useForm<ConfirmFormData>({
    mode: 'onTouched',
    resolver: zodResolver(confirmSchema),
    defaultValues: { loginPassword: '' },
  });

  const onSubmit = async ({ loginPassword }: ConfirmFormData) => {
    if (!userId || !token) return;
    setBusy(true);
    setStatus(undefined);
    const result = await confirmEmail({ userId, token, loginPassword });
    if (result.status !== 'failed') resetField('loginPassword');
    setStatus(result.status);
    setBusy(false);
  };

  const content = () => {
    if (!userId || !token) return <InvalidLink missing />;
    if (status === 'invalidLink') return <InvalidLink missing={false} />;
    if (status === 'confirmed') return <Confirmed />;

    return (
      <Stack component="form" noValidate onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
        <div>
          <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
            {t('screenConfirmEmail')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('confirmEmailLead')}
          </Typography>
        </div>

        {status && <Alert severity="error">{t(PROBLEM_TEXT[status])}</Alert>}

        <Controller
          name="loginPassword"
          control={control}
          render={({ field, fieldState }) => (
            <PasswordField
              {...field}
              label={t('loginPassword')}
              autoComplete="current-password"
              autoFocus
              required
              fullWidth
              disabled={busy}
              error={!!fieldState.error}
              helperText={fieldState.error?.message && t(fieldState.error.message)}
            />
          )}
        />
        <AppButton
          type="submit"
          size="large"
          fullWidth
          disabled={busy}
          startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
        >
          {busy ? t('confirmingEmail') : t('confirmEmailAction')}
        </AppButton>
        <Typography color="text.secondary" textAlign="center">
          {t('confirmEmailNotYou')}{' '}
          <Link component={RouterLink} to="/register">
            {t('registerAgain')}
          </Link>
        </Typography>
      </Stack>
    );
  };

  return (
    <AuthLayout asideTitle={t('confirmEmailAsideTitle')} asideText={t('confirmEmailAsideText')}>
      {content()}
    </AuthLayout>
  );
};

export const ConfirmEmail = () => {
  const { userId, token } = useLinkValues('/confirm-email');

  return <ConfirmEmailForm key={token} userId={userId} token={token} />;
};

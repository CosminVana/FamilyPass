import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Link, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useLocation } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { PasswordField } from '~/components/PasswordField';
import { AuthLayout } from '~/features/AuthLayout';
import { ResendConfirmation } from '~/features/EmailConfirmation';
import { type SignInProblem, useSignIn } from '~/features/SignIn';
import { finishSignOut, useAppDispatch, useAppStateSelector } from '~/store';

const signInSchema = z.object({
  email: z.email('emailInvalid'),
  password: z.string().min(1, 'loginPasswordRequired'),
});

type SignInFormData = z.infer<typeof signInSchema>;

const PROBLEM_TEXT: Record<SignInProblem, string> = {
  refused: 'signInRefused',
  tooManyRequests: 'signInTooManyRequests',
  failed: 'loginError',
};

export const Login = () => {
  const { t } = useTranslation();
  const signIn = useSignIn();
  const dispatch = useAppDispatch();
  const signOutUnconfirmed = useAppStateSelector(
    (state) => state.auth.notice === 'signOutUnconfirmed',
  );
  const state = useLocation().state as {
    passwordReset?: boolean;
    accountDeleted?: boolean;
  } | null;
  const passwordReset = state?.passwordReset;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SignInProblem>();
  const [refusedEmail, setRefusedEmail] = useState<string>();

  const { control, handleSubmit, resetField } = useForm<SignInFormData>({
    mode: 'onTouched',
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async ({ email, password }: SignInFormData) => {
    setBusy(true);
    setProblem(undefined);
    setRefusedEmail(undefined);
    const result = await signIn({ email: email.trim(), password });
    if (result.status === 'signedIn') return;

    resetField('password');
    setProblem(result.status);
    if (result.status === 'refused') setRefusedEmail(email.trim());
    setBusy(false);
  };

  return (
    <AuthLayout asideTitle={t('signInAsideTitle')} asideText={t('signInAsideText')}>
      <Stack component="form" noValidate onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
        <div>
          <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
            {t('signIn')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('signInLead')}
          </Typography>
        </div>

        {signOutUnconfirmed && (
          <Alert
            severity="warning"
            action={
              <Button
                color="inherit"
                size="small"
                sx={{ whiteSpace: 'nowrap' }}
                onClick={() => void dispatch(finishSignOut())}
              >
                {t('tryAgain')}
              </Button>
            }
          >
            {t('signOutUnconfirmed')}
          </Alert>
        )}
        {passwordReset && <Alert severity="success">{t('passwordResetSignIn')}</Alert>}
        {state?.accountDeleted && <Alert severity="success">{t('accountDeletedSignIn')}</Alert>}
        {problem && <Alert severity="error">{t(PROBLEM_TEXT[problem])}</Alert>}
        {refusedEmail && (
          <>
            <Typography variant="body2">{t('signInNewAccount')}</Typography>
            <ResendConfirmation key={refusedEmail} email={refusedEmail} />
          </>
        )}

        <Controller
          name="email"
          control={control}
          render={({ field, fieldState }) => (
            <AppTextField
              {...field}
              label={t('email')}
              type="email"
              autoComplete="username"
              required
              fullWidth
              disabled={busy}
              error={!!fieldState.error}
              helperText={fieldState.error?.message && t(fieldState.error.message)}
            />
          )}
        />
        <div>
          <Controller
            name="password"
            control={control}
            render={({ field, fieldState }) => (
              <PasswordField
                {...field}
                label={t('loginPassword')}
                autoComplete="current-password"
                required
                fullWidth
                disabled={busy}
                error={!!fieldState.error}
                helperText={fieldState.error?.message && t(fieldState.error.message)}
              />
            )}
          />
          <Typography variant="body2" textAlign="right" sx={{ mt: 1 }}>
            <Link component={RouterLink} to="/forgot-password" underline="hover">
              {t('forgotLoginPassword')}
            </Link>
          </Typography>
        </div>

        <AppButton type="submit" size="large" fullWidth disabled={busy}>
          {t('signIn')}
        </AppButton>
        <Typography color="text.secondary" textAlign="center">
          {t('signInNewHere')}{' '}
          <Link component={RouterLink} to="/register">
            {t('createAnAccount')}
          </Link>
        </Typography>
      </Stack>
    </AuthLayout>
  );
};

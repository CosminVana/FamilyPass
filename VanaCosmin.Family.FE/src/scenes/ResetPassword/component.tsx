import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import { AuthLayout } from '~/features/AuthLayout';
import { type ResetPasswordResult, useResetPassword } from '~/features/LoginPassword';
import { useLinkValues } from '~/hooks/useLinkValues';
import { LOGIN_PASSWORD_MIN_LENGTH } from '~/security/loginPasswordPolicy';

const resetSchema = z
  .object({
    newPassword: z.string().min(LOGIN_PASSWORD_MIN_LENGTH, 'loginPasswordTooShort'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'passwordsDoNotMatch',
  });

type ResetFormData = z.infer<typeof resetSchema>;

type Problem = 'tooManyRequests' | 'failed';

const PROBLEM_TEXT: Record<Problem, string> = {
  tooManyRequests: 'signInTooManyRequests',
  failed: 'resetPasswordFailed',
};

const NewLinkRequest = ({ missing }: { missing: boolean }) => {
  const { t } = useTranslation();

  return (
    <Stack spacing={2.5}>
      <div>
        <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
          {t(missing ? 'linkMissingTitle' : 'resetLinkInvalidTitle')}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          {t(missing ? 'linkMissingText' : 'resetLinkInvalidText')}
        </Typography>
      </div>
      <Button component={Link} to="/forgot-password" variant="contained" size="large" fullWidth>
        {t('requestNewLink')}
      </Button>
    </Stack>
  );
};

type ResetPasswordFormProps = { userId?: string; token?: string };

const ResetPasswordForm = ({ userId, token }: ResetPasswordFormProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const resetPassword = useResetPassword();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [linkInvalid, setLinkInvalid] = useState(false);

  const { control, handleSubmit, resetField, setError } = useForm<ResetFormData>({
    mode: 'onTouched',
    resolver: zodResolver(resetSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async ({ newPassword }: ResetFormData) => {
    if (!userId || !token) return;
    setBusy(true);
    setProblem(undefined);
    const result: ResetPasswordResult = await resetPassword(userId, token, newPassword);

    switch (result.status) {
      case 'reset':
        void navigate('/login', { replace: true, state: { passwordReset: true } });
        return;
      case 'invalidLink':
        setLinkInvalid(true);
        return;
      case 'rejected':
        setError('newPassword', { type: 'server', message: result.message });
        break;
      default:
        setProblem(result.status);
    }
    resetField('confirmPassword');
    setBusy(false);
  };

  return (
    <AuthLayout
      asideTitle={t('forgotPasswordAsideTitle')}
      asideText={t('forgotPasswordAsideText')}
      backTo="/login"
    >
      {!userId || !token || linkInvalid ? (
        <NewLinkRequest missing={!linkInvalid} />
      ) : (
        <Stack component="form" noValidate onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
          <div>
            <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
              {t('screenResetPassword')}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              {t('resetPasswordLead')}
            </Typography>
          </div>

          {problem && <Alert severity="error">{t(PROBLEM_TEXT[problem])}</Alert>}

          <Controller
            name="newPassword"
            control={control}
            render={({ field, fieldState }) => (
              <PasswordField
                {...field}
                label={t('newLoginPassword')}
                autoComplete="new-password"
                autoFocus
                required
                fullWidth
                disabled={busy}
                error={!!fieldState.error}
                helperText={
                  fieldState.error?.type === 'server'
                    ? fieldState.error.message
                    : fieldState.error?.message
                      ? t(fieldState.error.message)
                      : t('loginPasswordHelp')
                }
              />
            )}
          />
          <Controller
            name="confirmPassword"
            control={control}
            render={({ field, fieldState }) => (
              <PasswordField
                {...field}
                label={t('confirmNewLoginPassword')}
                autoComplete="new-password"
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
            {busy ? t('changing') : t('setNewLoginPassword')}
          </AppButton>
        </Stack>
      )}
    </AuthLayout>
  );
};

export const ResetPassword = () => {
  const { userId, token } = useLinkValues('/reset-password');

  return <ResetPasswordForm key={token} userId={userId} token={token} />;
};

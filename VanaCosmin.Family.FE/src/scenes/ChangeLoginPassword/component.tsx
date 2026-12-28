import { zodResolver } from '@hookform/resolvers/zod';
import { SyncProblemRounded } from '@mui/icons-material';
import { Alert, Box, CircularProgress, Paper, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { BrandMark } from '~/components/BrandMark';
import { PasswordField } from '~/components/PasswordField';
import { type ChangeLoginPasswordResult, useChangeLoginPassword } from '~/features/LoginPassword';
import { SignOutButton } from '~/features/SignOutButton';
import { hasPendingUnlock } from '~/features/Unlock';
import { useReturnTo } from '~/hooks/useReturnTo';
import { LOGIN_PASSWORD_MIN_LENGTH } from '~/security/loginPasswordPolicy';

const changeSchema = z
  .object({
    newPassword: z.string().min(LOGIN_PASSWORD_MIN_LENGTH, 'loginPasswordTooShort'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'passwordsDoNotMatch',
  });

type ChangeFormData = z.infer<typeof changeSchema>;

type Problem = 'lockedOut' | 'tooManyRequests' | 'failed';

const PROBLEM_TEXT: Record<Problem, string> = {
  lockedOut: 'signInLockedOut',
  tooManyRequests: 'signInTooManyRequests',
  failed: 'changeLoginPasswordFailed',
};

export const ChangeLoginPassword = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const returnTo = useReturnTo();
  const changePassword = useChangeLoginPassword();
  const [pending] = useState(hasPendingUnlock);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();

  const { control, handleSubmit, resetField, setError } = useForm<ChangeFormData>({
    mode: 'onTouched',
    resolver: zodResolver(changeSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  if (!pending) return <Navigate replace to={`/unlock${search}`} />;

  const onSubmit = async ({ newPassword }: ChangeFormData) => {
    setBusy(true);
    setProblem(undefined);
    const result: ChangeLoginPasswordResult = await changePassword(newPassword);

    switch (result.status) {
      case 'changed':
        void navigate(result.unlocked ? returnTo : `/unlock${search}`, { replace: true });
        return;
      case 'expired':
        void navigate(`/unlock${search}`, { replace: true });
        return;
      case 'similarToMaster':
        setError('newPassword', { type: 'similar', message: 'loginPasswordSimilarToMaster' });
        break;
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
    <Box
      component="main"
      sx={(theme) => ({
        minHeight: '100dvh',
        display: 'flex',
        alignItems: { xs: 'stretch', sm: 'center' },
        justifyContent: 'center',
        bgcolor: { sm: theme.palette.tint.grey },
        p: { sm: 3 },
      })}
    >
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          maxWidth: { sm: 460 },
          display: 'flex',
          flexDirection: 'column',
          p: { xs: 2, sm: 4 },
          borderRadius: { xs: 0, sm: 3 },
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Stack direction="row" alignItems="center" spacing={1.25}>
            <BrandMark />
            <Typography component="span" sx={{ fontSize: '1.125rem', fontWeight: 700 }}>
              {t('appName')}
            </Typography>
          </Stack>
          <SignOutButton variant="text" size="small" />
        </Stack>

        <Stack alignItems="center" textAlign="center" spacing={1} sx={{ mt: 4 }}>
          <SyncProblemRounded aria-hidden="true" color="warning" sx={{ fontSize: 48 }} />
          <Typography variant="h4" component="h1">
            {t('screenChangeLoginPassword')}
          </Typography>
          <Typography color="text.secondary">{t('changeLoginPasswordLead')}</Typography>
        </Stack>

        <Stack
          component="form"
          noValidate
          onSubmit={handleSubmit(onSubmit)}
          spacing={2.5}
          sx={{ mt: 3 }}
        >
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
                      : t('newLoginPasswordHelp')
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
            {busy ? t('changing') : t('changeAndContinue')}
          </AppButton>
        </Stack>
      </Paper>
    </Box>
  );
};

import { zodResolver } from '@hookform/resolvers/zod';
import { KeyOffRounded } from '@mui/icons-material';
import { Alert, CircularProgress, Link, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { AuthLayout } from '~/features/AuthLayout';
import {
  type ForgotPasswordResult,
  useForgotPassword,
  useResendCooldown,
} from '~/features/LoginPassword';

const requestSchema = z.object({ email: z.email('emailInvalid') });

type RequestFormData = z.infer<typeof requestSchema>;

type Problem = Exclude<ForgotPasswordResult['status'], 'sent'>;

const PROBLEM_TEXT: Record<Problem, string> = {
  tooManyRequests: 'signInTooManyRequests',
  failed: 'forgotPasswordFailed',
};

export const ForgotPassword = () => {
  const { t } = useTranslation();
  const forgotPassword = useForgotPassword();
  const cooldown = useResendCooldown();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [sentTo, setSentTo] = useState<string>();

  const { control, handleSubmit } = useForm<RequestFormData>({
    mode: 'onTouched',
    resolver: zodResolver(requestSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async ({ email }: RequestFormData) => {
    setBusy(true);
    setProblem(undefined);
    const result = await forgotPassword(email.trim());
    if (result.status === 'sent') {
      setSentTo(email.trim());
      cooldown.start();
    } else {
      setProblem(result.status);
    }
    setBusy(false);
  };

  return (
    <AuthLayout
      asideTitle={t('forgotPasswordAsideTitle')}
      asideText={t('forgotPasswordAsideText')}
      backTo="/login"
    >
      <Stack component="form" noValidate onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
        <div>
          <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
            {t('forgotPasswordTitle')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('forgotPasswordLead')}
          </Typography>
        </div>

        {sentTo && (
          <Alert severity="success">
            <Typography variant="subtitle2" component="p">
              {t('forgotPasswordSentTitle')}
            </Typography>
            {t('forgotPasswordSentText', { email: sentTo })}
          </Alert>
        )}
        {problem && <Alert severity="error">{t(PROBLEM_TEXT[problem])}</Alert>}

        <Controller
          name="email"
          control={control}
          render={({ field, fieldState }) => (
            <AppTextField
              {...field}
              label={t('email')}
              type="email"
              autoComplete="email"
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
          disabled={busy || cooldown.secondsLeft > 0}
          startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
        >
          {sentTo ? t('sendResetLinkAgain') : t('sendResetLink')}
        </AppButton>
        {cooldown.secondsLeft > 0 && (
          <Typography role="status" variant="body2" color="text.secondary" textAlign="center">
            {t('resendResetLinkIn', { seconds: cooldown.secondsLeft })}
          </Typography>
        )}

        <Alert severity="warning" role="note" icon={<KeyOffRounded />}>
          <Link component={RouterLink} to="/forgot-master-password" underline="hover">
            {t('forgotMasterInstead')}
          </Link>{' '}
          {t('forgotMasterInsteadText')}
        </Alert>
      </Stack>
    </AuthLayout>
  );
};

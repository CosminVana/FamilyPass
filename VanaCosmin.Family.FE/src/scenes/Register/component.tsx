import { zodResolver } from '@hookform/resolvers/zod';
import { Checkbox, FormControlLabel, FormHelperText, Link, Stack, Typography } from '@mui/material';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { Link as RouterLink, useNavigate } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { PasswordField } from '~/components/PasswordField';
import { AuthLayout } from '~/features/AuthLayout';
import { useRegistration } from '~/features/Registration';
import { LOGIN_PASSWORD_MIN_LENGTH } from '~/security/loginPasswordPolicy';

const accountSchema = z
  .object({
    email: z.email('emailInvalid'),
    loginPassword: z.string().min(LOGIN_PASSWORD_MIN_LENGTH, 'loginPasswordTooShort'),
    confirmLoginPassword: z.string(),
    acceptTerms: z.boolean().refine((value) => value, 'acceptTermsRequired'),
  })
  .refine((data) => data.loginPassword === data.confirmLoginPassword, {
    path: ['confirmLoginPassword'],
    message: 'passwordsDoNotMatch',
  });

type AccountFormData = z.infer<typeof accountSchema>;

export const Register = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { account, loginPasswordError, saveAccount } = useRegistration();

  const { control, handleSubmit, setError } = useForm<AccountFormData>({
    mode: 'onTouched',
    resolver: zodResolver(accountSchema),
    defaultValues: {
      email: account?.email ?? '',
      loginPassword: account?.loginPassword ?? '',
      confirmLoginPassword: account?.loginPassword ?? '',
      acceptTerms: !!account,
    },
  });

  useEffect(() => {
    if (loginPasswordError) {
      setError(
        'loginPassword',
        { type: 'server', message: loginPasswordError },
        { shouldFocus: true },
      );
    }
  }, [loginPasswordError, setError]);

  const onSubmit = ({ email, loginPassword }: AccountFormData) => {
    saveAccount({ email: email.trim(), loginPassword });
    void navigate('/register/master-password');
  };

  return (
    <AuthLayout
      asideTitle={t('registerAsideTitle')}
      asideText={t('registerAsideText')}
      step={{ current: 1, total: 2, name: t('registerStepAccount') }}
    >
      <Stack component="form" noValidate onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
        <div>
          <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
            {t('registerTitle')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('registerLead')}
          </Typography>
        </div>
        <Controller
          name="email"
          control={control}
          render={({ field, fieldState }) => (
            <AppTextField
              {...field}
              label={t('email')}
              type="email"
              autoComplete="email"
              required
              fullWidth
              error={!!fieldState.error}
              helperText={fieldState.error?.message && t(fieldState.error.message)}
            />
          )}
        />
        <Controller
          name="loginPassword"
          control={control}
          render={({ field, fieldState }) => (
            <PasswordField
              {...field}
              label={t('loginPassword')}
              autoComplete="new-password"
              required
              fullWidth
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
          name="confirmLoginPassword"
          control={control}
          render={({ field, fieldState }) => (
            <PasswordField
              {...field}
              label={t('confirmLoginPassword')}
              autoComplete="new-password"
              required
              fullWidth
              error={!!fieldState.error}
              helperText={fieldState.error?.message && t(fieldState.error.message)}
            />
          )}
        />
        <Controller
          name="acceptTerms"
          control={control}
          render={({ field: { value, onChange, onBlur, ref }, fieldState }) => (
            <div>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={value}
                    onChange={(event) => onChange(event.target.checked)}
                    onBlur={onBlur}
                    inputRef={ref}
                  />
                }
                label={
                  <Trans
                    i18nKey="policyConsentText"
                    values={{ terms: t('termsOfUse'), privacy: t('privacyPolicy') }}
                    components={{
                      termsLink: (
                        <Link component={RouterLink} to="/terms" target="_blank" rel="noopener" />
                      ),
                      privacyLink: (
                        <Link component={RouterLink} to="/privacy" target="_blank" rel="noopener" />
                      ),
                    }}
                  />
                }
              />
              {fieldState.error?.message && (
                <FormHelperText error>{t(fieldState.error.message)}</FormHelperText>
              )}
            </div>
          )}
        />
        <AppButton type="submit" size="large" fullWidth>
          {t('continue')}
        </AppButton>
        <Typography color="text.secondary" textAlign="center">
          {t('registerHaveAccount')}{' '}
          <Link component={RouterLink} to="/login">
            {t('signIn')}
          </Link>
        </Typography>
      </Stack>
    </AuthLayout>
  );
};

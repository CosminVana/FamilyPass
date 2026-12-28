import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Stack } from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import {
  type SettingsLoginPasswordResult,
  useSettingsLoginPassword,
} from '~/features/LoginPassword';
import { LOGIN_PASSWORD_MIN_LENGTH } from '~/security/loginPasswordPolicy';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'currentLoginPasswordRequired'),
    newPassword: z.string().min(LOGIN_PASSWORD_MIN_LENGTH, 'loginPasswordTooShort'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'passwordsDoNotMatch',
  });

type FormData = z.infer<typeof schema>;

const PROBLEM_TEXT: Partial<Record<SettingsLoginPasswordResult['status'], string>> = {
  lockedOut: 'signInLockedOut',
  tooManyRequests: 'signInTooManyRequests',
  failed: 'changeLoginPasswordFailed',
};

export const LoginPasswordForm = () => {
  const { t } = useTranslation();
  const change = useSettingsLoginPassword();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ severity: 'success' | 'error'; key: string }>();
  const { control, handleSubmit, reset, resetField, setError } = useForm<FormData>({
    mode: 'onTouched',
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const submit = async ({ currentPassword, newPassword }: FormData) => {
    setBusy(true);
    setMessage(undefined);
    const result = await change(currentPassword, newPassword);
    setBusy(false);
    switch (result.status) {
      case 'changed':
        reset();
        setMessage({ severity: 'success', key: 'loginPasswordChanged' });
        return;
      case 'similarToMaster':
        setError('newPassword', { type: 'similar', message: 'loginPasswordSimilarToMaster' });
        break;
      case 'wrongCurrent':
        setError('currentPassword', { type: 'wrong', message: 'currentLoginPasswordWrong' });
        break;
      case 'rejected':
        setError('newPassword', { type: 'server', message: result.message });
        break;
      default:
        setMessage({
          severity: 'error',
          key: PROBLEM_TEXT[result.status] ?? 'changeLoginPasswordFailed',
        });
    }
    resetField('confirmPassword');
  };

  const field = (name: keyof FormData, label: string, autoComplete: string, help?: string) => (
    <Controller
      name={name}
      control={control}
      render={({ field: input, fieldState }) => (
        <PasswordField
          {...input}
          label={label}
          autoComplete={autoComplete}
          required
          fullWidth
          disabled={busy}
          error={!!fieldState.error}
          helperText={
            fieldState.error?.type === 'server'
              ? fieldState.error.message
              : fieldState.error?.message
                ? t(fieldState.error.message)
                : help
          }
        />
      )}
    />
  );

  return (
    <Stack component="form" noValidate spacing={2} onSubmit={handleSubmit(submit)}>
      <Alert severity="info">{t('accountLoginPasswordInfo')}</Alert>
      {message && <Alert severity={message.severity}>{t(message.key)}</Alert>}
      {field('currentPassword', t('currentLoginPassword'), 'current-password')}
      {field('newPassword', t('newLoginPassword'), 'new-password', t('newLoginPasswordHelp'))}
      {field('confirmPassword', t('confirmNewLoginPassword'), 'new-password')}
      <Stack direction="row" justifyContent="flex-end">
        <AppButton type="submit" disabled={busy}>
          {busy ? t('accountLoginPasswordChecking') : t('accountLoginPasswordSave')}
        </AppButton>
      </Stack>
    </Stack>
  );
};

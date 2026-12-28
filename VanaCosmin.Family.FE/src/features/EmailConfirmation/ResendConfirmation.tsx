import { Alert, CircularProgress, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { useResendCooldown } from '~/features/LoginPassword';

import { type ResendConfirmationResult, useResendConfirmation } from './useResendConfirmation';

type Problem = Exclude<ResendConfirmationResult['status'], 'sent'>;

const PROBLEM_TEXT: Record<Problem, string> = {
  tooManyRequests: 'signInTooManyRequests',
  failed: 'resendConfirmationFailed',
};

type Props = {
  email?: string;
  waitFirst?: boolean;
};

export const ResendConfirmation = ({ email, waitFirst = false }: Props) => {
  const { t } = useTranslation();
  const resend = useResendConfirmation();
  const cooldown = useResendCooldown(undefined, waitFirst);
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [sentTo, setSentTo] = useState<string>();

  const onClick = async () => {
    const address = (email ?? typed).trim();
    if (!z.email().safeParse(address).success) {
      setInvalid(true);
      return;
    }

    setInvalid(false);
    setBusy(true);
    setProblem(undefined);
    const result = await resend(address);
    if (result.status === 'sent') {
      setSentTo(address);
      cooldown.start();
    } else {
      setProblem(result.status);
    }
    setBusy(false);
  };

  return (
    <Stack spacing={2}>
      {sentTo && <Alert severity="success">{t('resendConfirmationSent', { email: sentTo })}</Alert>}
      {problem && <Alert severity="error">{t(PROBLEM_TEXT[problem])}</Alert>}

      {email === undefined && (
        <AppTextField
          label={t('email')}
          type="email"
          autoComplete="email"
          required
          fullWidth
          value={typed}
          disabled={busy}
          error={invalid}
          helperText={invalid ? t('emailInvalid') : undefined}
          onChange={(event) => setTyped(event.target.value)}
        />
      )}

      <AppButton
        variant="outlined"
        size="large"
        fullWidth
        disabled={busy || cooldown.secondsLeft > 0}
        startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
        onClick={() => void onClick()}
      >
        {t('resendConfirmation')}
      </AppButton>
      {cooldown.secondsLeft > 0 && (
        <Typography role="status" variant="body2" color="text.secondary" textAlign="center">
          {t('resendConfirmationIn', { seconds: cooldown.secondsLeft })}
        </Typography>
      )}
    </Stack>
  );
};

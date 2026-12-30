import { Alert, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import {
  emailChangeFailure,
  type EmailChangeProblem,
  emailChangeProblem,
} from '~/hooks/useAccount';
import { useStepUp } from '~/hooks/useStepUp';
import { type AccountDetailsResponse, useRequestEmailChangeMutation } from '~/store';

const PROBLEM_TEXT: Record<EmailChangeProblem, string> = {
  invalid: 'accountEmailInvalid',
  same: 'accountEmailSame',
  tooMany: 'accountEmailTooMany',
  failed: 'accountEmailFailed',
};

export const EmailForm = ({ account }: { account: AccountDetailsResponse }) => {
  const { t } = useTranslation();
  const { requireStepUp } = useStepUp();
  const [requestChange] = useRequestEmailChangeMutation();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<EmailChangeProblem>();

  const submit = async () => {
    const found = emailChangeProblem(email, account.email);
    setProblem(found);
    if (found) return;
    if (!(await requireStepUp())) return;
    setBusy(true);
    const result = await requestChange({ newEmail: email.trim() });
    setBusy(false);
    if (result.error) {
      setProblem(emailChangeFailure(result.error));
      return;
    }
    setEmail('');
  };

  return (
    <Stack spacing={2}>
      <Typography>
        {account.email}
        {!account.emailConfirmed && (
          <Typography component="span" color="warning.main">
            {' '}
            · {t('accountEmailUnconfirmed')}
          </Typography>
        )}
      </Typography>
      {account.pendingEmail && (
        <Alert severity="info" data-testid="email-change-pending">
          {t('accountEmailPending', { email: account.pendingEmail })}
        </Alert>
      )}
      <Stack
        component="form"
        noValidate
        direction={{ xs: 'column', sm: 'row' }}
        gap={1.5}
        alignItems={{ sm: 'flex-start' }}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <AppTextField
          type="email"
          label={t('accountNewEmail')}
          value={email}
          autoComplete="email"
          disabled={busy}
          onChange={(event) => setEmail(event.target.value)}
          error={!!problem}
          helperText={problem ? t(PROBLEM_TEXT[problem]) : t('accountNewEmailHelp')}
          sx={{ flex: 1 }}
        />
        <AppButton type="submit" disabled={busy || !email.trim()} sx={{ minHeight: 56 }}>
          {t('accountChangeEmail')}
        </AppButton>
      </Stack>
    </Stack>
  );
};

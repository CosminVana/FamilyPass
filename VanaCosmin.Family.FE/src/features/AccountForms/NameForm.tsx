import { Alert, Stack } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { accountNameProblem, MAX_ACCOUNT_NAME_LENGTH } from '~/hooks/useAccount';
import { type AccountDetailsResponse, useUpdateAccountMutation } from '~/store';

export const NameForm = ({ account }: { account: AccountDetailsResponse }) => {
  const { t } = useTranslation();
  const [update, { isLoading }] = useUpdateAccountMutation();
  const [name, setName] = useState(account.name ?? '');
  const [message, setMessage] = useState<{ severity: 'success' | 'error'; key: string }>();
  const problem = accountNameProblem(name);

  const save = async () => {
    if (problem) return;
    setMessage(undefined);
    const result = await update({ name: name.trim() || null });
    setMessage(
      result.error
        ? { severity: 'error', key: 'accountNameFailed' }
        : { severity: 'success', key: 'accountNameSaved' },
    );
  };

  return (
    <Stack
      component="form"
      noValidate
      spacing={2}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'flex-start' }}>
        <AppTextField
          label={t('accountName')}
          value={name}
          autoComplete="name"
          disabled={isLoading}
          onChange={(event) => setName(event.target.value)}
          error={!!problem}
          helperText={
            problem
              ? t('accountNameTooLong', { max: MAX_ACCOUNT_NAME_LENGTH })
              : t('accountNameHelp')
          }
          sx={{ flex: 1 }}
        />
        <AppButton
          type="submit"
          disabled={isLoading || !!problem || name.trim() === (account.name ?? '')}
          sx={{ minHeight: 56 }}
        >
          {t('save')}
        </AppButton>
      </Stack>
      {message && <Alert severity={message.severity}>{t(message.key)}</Alert>}
    </Stack>
  );
};

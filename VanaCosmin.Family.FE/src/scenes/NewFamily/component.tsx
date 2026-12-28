import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { AppTextField } from '~/components/AppTextField';
import { AppPage } from '~/features/AppShell';
import {
  type FamilyNameProblem,
  familyNameProblem,
  MAX_FAMILY_NAME_LENGTH,
  useCreateFamily,
} from '~/hooks/useFamilies';

const NAME_ERROR: Record<FamilyNameProblem, string> = {
  required: 'familyNameRequired',
  tooLong: 'familyNameTooLong',
};

const RESULT_ERROR = {
  locked: 'vaultActionLocked',
  invalid: 'familyNameTooLong',
  failed: 'familyCreateFailed',
} as const;

export const NewFamily = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateFamily();
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const problem = familyNameProblem(name);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (problem || busy) return;
    setBusy(true);
    setError(undefined);
    const outcome = await create(name);
    setBusy(false);
    if (outcome.result !== 'done') {
      setError(RESULT_ERROR[outcome.result]);
      return;
    }
    void navigate(`/families/${outcome.familyId}`, {
      replace: true,
      state: { notice: outcome.vaultCreated ? 'familyCreated' : 'familyVaultFailed' },
    });
  };

  return (
    <AppPage title={t('screenNewFamily')} backTo="/families">
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack component="form" noValidate spacing={2.5} onSubmit={(e) => void submit(e)}>
            <Typography color="text.secondary">{t('familyCreateIntro')}</Typography>
            <AppTextField
              label={t('familyName')}
              value={name}
              required
              autoFocus
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setTouched(true)}
              error={touched && !!problem}
              helperText={
                touched && problem
                  ? t(NAME_ERROR[problem], { max: MAX_FAMILY_NAME_LENGTH })
                  : t('familyNameHint')
              }
              slotProps={{ htmlInput: { maxLength: MAX_FAMILY_NAME_LENGTH + 1 } }}
            />
            <Alert severity="info">{t('familyCreateVaultNote')}</Alert>
            {error && <Alert severity="error">{t(error, { max: MAX_FAMILY_NAME_LENGTH })}</Alert>}
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button component={Link} to="/families">
                {t('cancel')}
              </Button>
              <Button type="submit" variant="contained" disabled={busy}>
                {t('familyCreateSubmit')}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Box>
    </AppPage>
  );
};

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Stack } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AppButton } from '~/components/AppButton';
import type { FamilyCandidate } from '~/hooks/useFamilies';
import type { VaultActionResult, VaultDetails } from '~/hooks/useVaultActions';

import { FAILURE_TEXT, toDetails, vaultFormSchema, type VaultFormValues } from './common';
import { type NewVaultPeople, PeoplePicker } from './PeoplePicker';
import { VaultFields } from './VaultFields';

type Props = {
  onSubmit: (details: VaultDetails, people: NewVaultPeople) => Promise<VaultActionResult>;
  cancelTo: string;
  candidates?: readonly FamilyCandidate[];
};

export const VaultForm = ({ onSubmit, cancelTo, candidates }: Props) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<VaultActionResult, 'done'>>();
  const [people, setPeople] = useState<NewVaultPeople>({
    people: [],
    permission: 'Edit',
    accessEnd: 'never',
  });

  const { control, handleSubmit } = useForm<VaultFormValues>({
    mode: 'onTouched',
    resolver: zodResolver(vaultFormSchema),
    defaultValues: { name: '', hue: 'deep', icon: 'people' },
  });

  const submit = async (values: VaultFormValues) => {
    setBusy(true);
    setProblem(undefined);
    const result = await onSubmit(toDetails(values), people);
    setBusy(false);
    if (result !== 'done') setProblem(result);
  };

  return (
    <form noValidate onSubmit={handleSubmit(submit)} aria-label={t('screenNewVault')}>
      <Stack spacing={3}>
        {problem && <Alert severity="error">{t(FAILURE_TEXT[problem])}</Alert>}
        <VaultFields control={control} disabled={busy} />
        <PeoplePicker value={people} onChange={setPeople} disabled={busy} candidates={candidates} />
        <Alert severity="info">{t('vaultCreateInfo')}</Alert>
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button variant="text" component={Link} to={cancelTo} disabled={busy}>
            {t('cancel')}
          </Button>
          <AppButton type="submit" disabled={busy}>
            {t('vaultCreate')}
          </AppButton>
        </Stack>
      </Stack>
    </form>
  );
};

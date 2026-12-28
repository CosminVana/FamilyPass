import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import type { VaultActionResult, VaultDetails } from '~/hooks/useVaultActions';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

import { FAILURE_TEXT, toDetails, vaultFormSchema, type VaultFormValues } from './common';
import { VaultFields } from './VaultFields';

type Props = {
  vault: VaultSummary;
  onClose: () => void;
  onSubmit: (details: VaultDetails) => Promise<VaultActionResult>;
};

export const RenameVaultDialog = ({ vault, onClose, onSubmit }: Props) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<VaultActionResult, 'done'>>();

  const { control, handleSubmit } = useForm<VaultFormValues>({
    mode: 'onTouched',
    resolver: zodResolver(vaultFormSchema),
    defaultValues: { name: vault.name ?? '', hue: vault.hue, icon: vault.icon },
  });

  const submit = async (values: VaultFormValues) => {
    setBusy(true);
    setProblem(undefined);
    const result = await onSubmit(toDetails(values));
    setBusy(false);
    if (result === 'done') onClose();
    else setProblem(result);
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <form noValidate onSubmit={handleSubmit(submit)} aria-label={t('vaultRenameTitle')}>
        <DialogTitle>{t('vaultRenameTitle')}</DialogTitle>
        <DialogContent>
          {problem && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {t(FAILURE_TEXT[problem])}
            </Alert>
          )}
          <VaultFields control={control} disabled={busy} />
        </DialogContent>
        <DialogActions>
          <AppButton variant="text" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </AppButton>
          <AppButton type="submit" disabled={busy}>
            {t('save')}
          </AppButton>
        </DialogActions>
      </form>
    </Dialog>
  );
};

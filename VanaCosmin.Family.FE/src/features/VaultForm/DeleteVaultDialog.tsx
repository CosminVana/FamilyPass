import {
  Alert,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import type { VaultActionResult } from '~/hooks/useVaultActions';

import { FAILURE_TEXT } from './common';

type Props = {
  name?: string;
  itemCount?: number;
  onClose: () => void;
  onConfirm: () => Promise<VaultActionResult>;
};

const normalize = (value: string) => value.trim().toLocaleLowerCase();

export const DeleteVaultDialog = ({ name, itemCount, onClose, onConfirm }: Props) => {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<VaultActionResult, 'done'>>();
  const expected = name?.trim() || t('vaultDeleteWord');
  const matches = normalize(typed) === normalize(expected);

  const confirm = async () => {
    if (!matches) return;
    setBusy(true);
    setProblem(undefined);
    const result = await onConfirm();
    setBusy(false);
    if (result !== 'done') setProblem(result);
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <form
        noValidate
        aria-label={t('vaultDeleteTitle')}
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <DialogTitle>{t('vaultDeleteTitle')}</DialogTitle>
        <DialogContent>
          {problem && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {t(FAILURE_TEXT[problem])}
            </Alert>
          )}
          <DialogContentText sx={{ mb: 2 }}>
            {itemCount === undefined
              ? t('vaultDeleteText')
              : t('vaultDeleteTextCount', { count: itemCount })}
          </DialogContentText>
          <AppTextField
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            label={t('vaultDeleteType', { name: expected })}
            fullWidth
            autoFocus
            autoComplete="off"
            disabled={busy}
          />
        </DialogContent>
        <DialogActions>
          <AppButton variant="text" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </AppButton>
          <AppButton type="submit" color="error" disabled={busy || !matches}>
            {t('vaultDeleteConfirm')}
          </AppButton>
        </DialogActions>
      </form>
    </Dialog>
  );
};

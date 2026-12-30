import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';

import type { VaultDamage } from './damage';
import { DamageList } from './DamageList';
import { rotationStopText } from './stopText';

type Props = { damage: VaultDamage; onClose: () => void };

export const DamagedVaultDialog = ({ damage, onClose }: Props) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      maxWidth="sm"
      fullWidth
      onClose={onClose}
      aria-labelledby="damaged-vault-title"
      data-testid="damaged-vault"
    >
      <DialogTitle id="damaged-vault-title">{t('damageTitle')}</DialogTitle>
      <DialogContent>
        <Typography>
          {t(rotationStopText('damaged'), { name: damage.vaultName ?? t('vaultUnnamed') })}
        </Typography>
        <DamageList damage={damage} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('close')}</Button>
      </DialogActions>
    </Dialog>
  );
};

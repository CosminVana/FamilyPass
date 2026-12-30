import { FingerprintRounded } from '@mui/icons-material';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { normalizeGuid } from '~/crypto';
import { ComparePersonDialog } from '~/features/Contacts';
import { isVaultOwner } from '~/hooks/useVaultMembers';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';

import { rotationQuestionText } from './stopText';
import type { OpenQuestion } from './useRotationQuestion';

export const RotationQuestionDialog = ({ question, onAnswer }: OpenQuestion) => {
  const { t } = useTranslation();
  const [comparing, setComparing] = useState(false);
  const { vaults } = useVaultSummaries();
  const { name, reason, vaultId, userId, recipient } = question;
  const isOwner = isVaultOwner(
    vaults.find((vault) => normalizeGuid(vault.id) === normalizeGuid(vaultId)),
    userId,
  );
  const who = recipient?.email && recipient.email !== name ? `${name} (${recipient.email})` : name;

  if (comparing)
    return (
      <ComparePersonDialog
        userId={userId}
        onClose={(verified) => (verified ? onAnswer('compared') : setComparing(false))}
      />
    );

  return (
    <Dialog
      open
      maxWidth="sm"
      fullWidth
      onClose={() => onAnswer('cancel')}
      aria-labelledby="rotation-question-title"
    >
      <DialogTitle id="rotation-question-title">
        {t(reason === 'unpinned' ? 'rotationAskUnpinnedTitle' : 'rotationAskChangedTitle', {
          name,
        })}
      </DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>{t(rotationQuestionText(reason, isOwner), { who })}</Typography>
        <Alert severity="info">{t('rotationAskNothingSent')}</Alert>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={() => onAnswer('cancel')}>{t('cancel')}</Button>
        {!isOwner && (
          <Button color="error" onClick={() => onAnswer('remove')}>
            {t('rotationAskRemove')}
          </Button>
        )}
        {reason === 'unpinned' && (
          <Button variant="outlined" onClick={() => onAnswer('keep')}>
            {t('rotationAskKeep')}
          </Button>
        )}
        <Button
          variant="contained"
          startIcon={<FingerprintRounded />}
          onClick={() => setComparing(true)}
        >
          {t('grantCompare')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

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

import { ComparePersonDialog } from '~/features/Contacts';

import type { OpenQuestion } from './useRotationQuestion';

export const RotationQuestionDialog = ({ question, onAnswer }: OpenQuestion) => {
  const { t } = useTranslation();
  const [comparing, setComparing] = useState(false);
  const { name, reason, userId, recipient } = question;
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
        <Typography sx={{ mb: 2 }}>
          {t(reason === 'unpinned' ? 'rotationAskUnpinnedText' : 'rotationAskChangedText', { who })}
        </Typography>
        <Alert severity="info">{t('rotationAskNothingSent')}</Alert>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={() => onAnswer('cancel')}>{t('cancel')}</Button>
        <Button color="error" onClick={() => onAnswer('remove')}>
          {t('rotationAskRemove')}
        </Button>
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

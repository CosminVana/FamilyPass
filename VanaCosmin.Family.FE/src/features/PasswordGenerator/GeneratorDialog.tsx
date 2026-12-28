import { CloseRounded } from '@mui/icons-material';
import { Dialog, DialogContent, DialogTitle, IconButton, Stack, Tooltip } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { PasswordGenerator } from './component';

type Props = {
  open: boolean;
  onClose: () => void;
  onUse: (secret: string) => void;
};

export const GeneratorDialog = ({ open, onClose, onUse }: Props) => {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth aria-labelledby="generator-title">
      <DialogTitle component="div" sx={{ pr: 1 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <span id="generator-title">{t('screenGenerator')}</span>
          <Tooltip title={t('close')}>
            <IconButton aria-label={t('close')} onClick={onClose}>
              <CloseRounded />
            </IconButton>
          </Tooltip>
        </Stack>
      </DialogTitle>
      <DialogContent>
        <PasswordGenerator
          onUse={(secret) => {
            onUse(secret);
            onClose();
          }}
        />
      </DialogContent>
    </Dialog>
  );
};

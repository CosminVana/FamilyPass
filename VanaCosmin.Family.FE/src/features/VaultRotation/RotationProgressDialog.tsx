import { Dialog, DialogContent, DialogTitle, LinearProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

type Props = {
  itemCount: number | null;
};

export const RotationProgressDialog = ({ itemCount }: Props) => {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      maxWidth="xs"
      fullWidth
      aria-labelledby="rotation-progress-title"
      disableEscapeKeyDown
    >
      <DialogTitle id="rotation-progress-title">{t('rotationRunningTitle')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>
          {itemCount === null
            ? t('rotationReading')
            : t('rotationReencrypting', { count: itemCount })}
        </Typography>
        <LinearProgress aria-label={t('rotationRunningTitle')} />
      </DialogContent>
    </Dialog>
  );
};

import {
  type ButtonProps,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
} from '@mui/material';
import { type PropsWithChildren } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';

type Props = PropsWithChildren<{
  open: boolean;
  onCancel: () => void;
  confirmBtnLabel?: string;
  confirmBtnColor?: ButtonProps['color'];
  confirmBtnStartIcon?: ButtonProps['startIcon'];
  onConfirm?: () => void;
}>;

export const ConfirmationDialog = ({
  open,
  children,
  confirmBtnColor,
  confirmBtnLabel,
  confirmBtnStartIcon,
  onConfirm,
  onCancel,
}: Props) => {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth>
      <DialogContent>
        <DialogContentText>{children}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <AppButton onClick={onCancel} variant="text">
          {t('cancel')}
        </AppButton>
        {onConfirm ? (
          <AppButton
            color={confirmBtnColor}
            startIcon={confirmBtnStartIcon}
            onClick={onConfirm}
            autoFocus
          >
            {confirmBtnLabel || t('confirm')}
          </AppButton>
        ) : null}
      </DialogActions>
    </Dialog>
  );
};

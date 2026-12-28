import { Alert, type AlertProps, Snackbar } from '@mui/material';
import { type PropsWithChildren, type ReactNode } from 'react';

type Props = PropsWithChildren<{
  open: boolean;
  severity: AlertProps['severity'];
  onClose: () => void;
  action?: ReactNode;
}>;

export const AppSnackbar = ({ children, open, severity, onClose, action }: Props) => {
  return (
    <Snackbar open={open} autoHideDuration={6000} onClose={onClose}>
      <Alert
        onClose={onClose}
        action={action}
        severity={severity}
        variant="filled"
        sx={{ width: '100%', color: 'common.white' }}
      >
        {children}
      </Alert>
    </Snackbar>
  );
};

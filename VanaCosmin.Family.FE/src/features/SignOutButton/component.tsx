import { LogoutRounded } from '@mui/icons-material';
import { Button, type ButtonProps } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { signOut, useAppDispatch } from '~/store';

export const SignOutButton = (props: Omit<ButtonProps, 'onClick'>) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  return (
    <Button
      variant="outlined"
      color="inherit"
      startIcon={<LogoutRounded />}
      onClick={() => void dispatch(signOut())}
      {...props}
    >
      {t('signOut')}
    </Button>
  );
};

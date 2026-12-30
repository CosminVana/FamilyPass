import { LogoutRounded } from '@mui/icons-material';
import { Button, type ButtonProps } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { endSession, useAppDispatch, useLogoutMutation } from '~/store';

export const SignOutButton = (props: Omit<ButtonProps, 'onClick'>) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [logout, { isLoading }] = useLogoutMutation();

  const onSignOut = () => {
    void logout().finally(() => dispatch(endSession()));
  };

  return (
    <Button
      variant="outlined"
      color="inherit"
      startIcon={<LogoutRounded />}
      disabled={isLoading}
      onClick={onSignOut}
      {...props}
    >
      {t('signOut')}
    </Button>
  );
};

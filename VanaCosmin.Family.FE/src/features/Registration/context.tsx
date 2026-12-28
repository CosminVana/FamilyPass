import { type ReactNode, useState } from 'react';
import { Outlet } from 'react-router';

import {
  type AccountDetails,
  RegistrationContext,
  type RegistrationState,
} from './useRegistration';

type ProviderProps = {
  children: ReactNode;
  initialAccount?: AccountDetails;
};

export const RegistrationProvider = ({ children, initialAccount }: ProviderProps) => {
  const [account, setAccount] = useState<AccountDetails | undefined>(initialAccount);
  const [loginPasswordError, setLoginPasswordError] = useState<string>();

  const value: RegistrationState = {
    account,
    loginPasswordError,
    saveAccount: (next) => {
      setAccount(next);
      setLoginPasswordError(undefined);
    },
    setLoginPasswordError,
  };

  return <RegistrationContext value={value}>{children}</RegistrationContext>;
};

export const RegistrationFlow = () => (
  <RegistrationProvider>
    <Outlet />
  </RegistrationProvider>
);

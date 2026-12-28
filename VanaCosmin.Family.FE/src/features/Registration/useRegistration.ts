import { createContext, use } from 'react';

export type AccountDetails = {
  email: string;
  loginPassword: string;
};

export type RegistrationState = {
  account?: AccountDetails;
  loginPasswordError?: string;
  saveAccount: (account: AccountDetails) => void;
  setLoginPasswordError: (message: string | undefined) => void;
};

export const RegistrationContext = createContext<RegistrationState | undefined>(undefined);

export const useRegistration = (): RegistrationState => {
  const state = use(RegistrationContext);
  if (!state) throw new Error('useRegistration must be used inside RegistrationProvider.');
  return state;
};

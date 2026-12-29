import type {
  BaseQueryFn,
  EndpointBuilder,
  FetchArgs,
  FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';

import { describeDevice } from '../../auth/describeDevice';

export type UserAccount = {
  id: string;
  email: string;
  roles: string[];
};

type AccountResponse = UserAccount;

export type LoginResponse = {
  accessToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
};

type LoginInput = {
  email: string;
  password: string;
  deviceName?: string;
};

export type RegistrationInput = {
  email: string;
  loginPassword: string;
  authKey: string;
  keyBundle: {
    userId: string;
    kdfSalt: string;
    kdfMemoryKiB: number;
    kdfIterations: number;
    encryptedAccountKey: string;
    publicEncryptionKey: string;
    publicSigningKey: string;
    publicKeySignature: string;
    encryptedPrivateEncryptionKey: string;
    encryptedPrivateSigningKey: string;
    encryptedContacts: string;
    personalVault: {
      id: string;
      encryptedMetadata: string;
      encryptedRoster: string;
      encryptedVaultKey: string;
    };
  };
};

export type ResetPasswordInput = {
  userId: string;
  token: string;
  newPassword: string;
};

export type ConfirmEmailInput = {
  userId: string;
  token: string;
  loginPassword: string;
};

export const endpoints = (
  builder: EndpointBuilder<
    BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError>,
    string,
    'api'
  >,
) => ({
  account: builder.query<AccountResponse, void>({
    query: () => ({
      url: '/auth/current-user-details',
      method: 'GET',
    }),
    providesTags: ['Account'],
  }),
  login: builder.mutation<LoginResponse, LoginInput>({
    query: (credentials) => ({
      url: '/auth/login',
      method: 'POST',
      body: { deviceName: describeDevice(), ...credentials },
    }),
  }),
  logout: builder.mutation<void, void>({
    query: () => ({
      url: '/auth/logout',
      method: 'POST',
    }),
  }),
  stepUp: builder.mutation<LoginResponse, { password: string }>({
    query: (body) => ({ url: '/auth/step-up', method: 'POST', body }),
  }),
  forgotPassword: builder.mutation<void, { email: string }>({
    query: (body) => ({ url: '/auth/forgot-password', method: 'POST', body }),
  }),
  resetPassword: builder.mutation<void, ResetPasswordInput>({
    query: (body) => ({ url: '/auth/reset-password', method: 'POST', body }),
  }),
  confirmEmail: builder.mutation<void, ConfirmEmailInput>({
    query: (body) => ({ url: '/auth/confirm-email', method: 'POST', body }),
  }),
  resendEmailConfirmation: builder.mutation<void, { email: string }>({
    query: (body) => ({ url: '/auth/confirm-email/resend', method: 'POST', body }),
  }),
  register: builder.mutation<void, RegistrationInput>({
    query: (registration) => ({
      url: '/auth/register',
      method: 'POST',
      body: registration,
    }),
  }),
});

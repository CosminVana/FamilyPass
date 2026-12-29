import type { ApiEndpointBuilder } from '../builder';

export type UserPublicKeysResponse = {
  userId: string;
  email: string | null;
  displayName: string | null;
  publicEncryptionKey: string;
  publicSigningKey: string;
  publicKeySignature: string;
  accountKeyVersion: number;
};

export const endpoints = (builder: ApiEndpointBuilder) => ({
  lookupUser: builder.query<UserPublicKeysResponse, string>({
    query: (email) => ({ url: '/users/lookup', method: 'GET', params: { email } }),
    keepUnusedDataFor: 30,
  }),
  userKeys: builder.query<UserPublicKeysResponse, string>({
    query: (userId) => ({ url: `/users/${encodeURIComponent(userId)}/keys`, method: 'GET' }),
    keepUnusedDataFor: 30,
  }),
});

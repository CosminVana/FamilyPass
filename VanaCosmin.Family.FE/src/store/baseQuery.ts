import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { fetchBaseQuery } from '@reduxjs/toolkit/query/react';

import { API_PATH } from '~/config';
import { AUTH_KEY_HEADER, getAuthKeyHeader, keyRing } from '~/crypto';

import { refreshAccessToken, REQUESTED_WITH_HEADER } from './auth/refresh';
import { authKeyRejected, resetAuth } from './auth/slice';
import { requestStepUp, STEP_UP_ERROR_KEY } from './auth/stepUp';
import { getAccessToken } from './auth/tokenStore';

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_PATH,
  prepareHeaders: (headers) => {
    const token = getAccessToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    return headers;
  },
});

const urlOf = (args: string | FetchArgs) => (typeof args === 'string' ? args : args.url);

const methodOf = (args: string | FetchArgs) =>
  (typeof args === 'string' ? 'GET' : (args.method ?? 'GET')).toUpperCase();

const isAuthEndpoint = (args: string | FetchArgs) => /^\/?auth\//i.test(urlOf(args));

const isStepUpEndpoint = (args: string | FetchArgs) => /^\/?auth\/step-up\/?$/i.test(urlOf(args));

const usesAccessToken = (args: string | FetchArgs) =>
  !isAuthEndpoint(args) || isStepUpEndpoint(args);

const withAuthDefaults = (args: string | FetchArgs): string | FetchArgs => {
  if (!isAuthEndpoint(args)) {
    return args;
  }

  const fetchArgs = typeof args === 'string' ? { url: args } : args;
  return {
    ...fetchArgs,
    credentials: 'include',
    headers: { ...REQUESTED_WITH_HEADER, ...(fetchArgs.headers as Record<string, string>) },
  };
};

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const AUTH_KEY_EXEMPT: { method?: string; path: RegExp }[] = [
  { path: /^\/?auth\//i },
  { method: 'PUT', path: /^\/?account\/password\/?$/i },
  { method: 'DELETE', path: /^\/?account\/?$/i },
];

export const requiresAuthKey = (args: string | FetchArgs): boolean => {
  const method = methodOf(args);
  const url = urlOf(args).split('?')[0];
  return (
    CHANGING_METHODS.has(method) &&
    !AUTH_KEY_EXEMPT.some((rule) => (!rule.method || rule.method === method) && rule.path.test(url))
  );
};

export const LOCKED_ERROR = 'LOCKED';

export const AUTH_KEY_ERROR_KEY = 'AuthKey';

const lockedResult = { error: { status: 'CUSTOM_ERROR', error: LOCKED_ERROR } } as const;

const withAuthKey = (args: string | FetchArgs): string | FetchArgs => {
  const fetchArgs = typeof args === 'string' ? { url: args } : args;
  return {
    ...fetchArgs,
    headers: {
      ...(fetchArgs.headers as Record<string, string> | undefined),
      [AUTH_KEY_HEADER]: getAuthKeyHeader(),
    },
  };
};

const prepare = (args: string | FetchArgs): string | FetchArgs | undefined => {
  const request = withAuthDefaults(args);
  if (!requiresAuthKey(args)) return request;
  return keyRing.isUnlocked() ? withAuthKey(request) : undefined;
};

const hasErrorKey = (error: FetchBaseQueryError | undefined, key: string) =>
  error?.status === 403 &&
  typeof error.data === 'object' &&
  !!error.data &&
  'errors' in error.data &&
  typeof error.data.errors === 'object' &&
  !!error.data.errors &&
  key in error.data.errors;

const isAuthKeyRejection = (error: FetchBaseQueryError | undefined) =>
  hasErrorKey(error, AUTH_KEY_ERROR_KEY);

const isStepUpRequired = (error: FetchBaseQueryError | undefined) =>
  hasErrorKey(error, STEP_UP_ERROR_KEY);

export const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const request = prepare(args);
  if (!request) return lockedResult;

  let result = await rawBaseQuery(request, api, extraOptions);

  if (result.error?.status === 401 && usesAccessToken(args)) {
    const token = await refreshAccessToken();
    if (!token) {
      api.dispatch(resetAuth());
      return result;
    }

    const retry = prepare(args);
    if (!retry) return lockedResult;
    result = await rawBaseQuery(retry, api, extraOptions);
  }

  if (isStepUpRequired(result.error) && (await requestStepUp())) {
    const retry = prepare(args);
    if (!retry) return lockedResult;
    result = await rawBaseQuery(retry, api, extraOptions);
  }

  if (isAuthKeyRejection(result.error)) {
    keyRing.lock();
    api.dispatch(authKeyRejected());
  }

  return result;
};

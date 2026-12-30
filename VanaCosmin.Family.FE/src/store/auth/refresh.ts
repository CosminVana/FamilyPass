import { API_PATH } from '~/config';

import { setAccessToken, watchSession } from './tokenStore';

export const REQUESTED_WITH_HEADER = { 'X-Requested-With': 'XMLHttpRequest' } as const;

const RETRY_DELAY_MS = 300;

type TokenResponse = { accessToken: string; expiresIn: number; tokenType: string };

function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}

export const joinUrl = (base: string, path: string) =>
  `${withoutTrailingSlashes(base)}/${path.replace(/^\/+/, '')}`;

export const apiUrl = (path: string) => joinUrl(API_PATH, path);

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const requestRefresh = () =>
  fetch(apiUrl('auth/refresh'), {
    method: 'POST',
    credentials: 'include',
    headers: REQUESTED_WITH_HEADER,
  });

const refreshOnce = async (): Promise<string | null> => {
  try {
    let response = await requestRefresh();

    if (response.status === 409) {
      await delay(RETRY_DELAY_MS);
      response = await requestRefresh();
    }

    if (!response.ok) {
      return null;
    }

    const { accessToken } = (await response.json()) as TokenResponse;
    return accessToken;
  } catch {
    return null;
  }
};

let inFlight: Promise<string | null> | null = null;

const refreshForSession = async (): Promise<string | null> => {
  const isSameSession = watchSession();
  const token = await refreshOnce();
  if (!isSameSession()) return null;
  setAccessToken(token);
  return token;
};

export const refreshAccessToken = (): Promise<string | null> => {
  inFlight ??= refreshForSession().finally(() => {
    inFlight = null;
  });

  return inFlight;
};

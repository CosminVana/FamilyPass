import { useSearchParams } from 'react-router';

export const RETURN_TO_PARAM = 'returnTo';
export const DEFAULT_RETURN_TO = '/items';

const PROBE_ORIGIN = 'https://app.invalid';

export const safeReturnTo = (value: string | null | undefined): string => {
  if (!value?.startsWith('/')) return DEFAULT_RETURN_TO;
  try {
    const url = new URL(value, PROBE_ORIGIN);
    return url.origin === PROBE_ORIGIN
      ? `${url.pathname}${url.search}${url.hash}`
      : DEFAULT_RETURN_TO;
  } catch {
    return DEFAULT_RETURN_TO;
  }
};

export const returnToSearch = (pathname: string, search = '') =>
  `?${new URLSearchParams({ [RETURN_TO_PARAM]: `${pathname}${search}` }).toString()}`;

export const useReturnTo = (): string => {
  const [searchParams] = useSearchParams();
  return safeReturnTo(searchParams.get(RETURN_TO_PARAM));
};

export const useReturnToOr = (fallback: string): string => {
  const [searchParams] = useSearchParams();
  const value = searchParams.get(RETURN_TO_PARAM);
  return value ? safeReturnTo(value) : fallback;
};

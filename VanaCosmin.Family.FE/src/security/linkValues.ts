const LINK_PATHS = [
  '/confirm-email',
  '/reset-password',
  '/settings/account/confirm-email',
  '/families/invitations',
] as const;

export type LinkPath = (typeof LINK_PATHS)[number];
export type LinkValues = Readonly<Record<string, string | undefined>>;

type Address = { pathname: string; hash: string };

const NO_VALUES: LinkValues = {};

let opened: { path: LinkPath; values: LinkValues } | undefined;
const listeners = new Set<() => void>();

const setOpened = (link: typeof opened) => {
  opened = link;
  listeners.forEach((notify) => notify());
};

export const openLink = ({ pathname, hash }: Address): boolean => {
  const path = LINK_PATHS.find((candidate) => candidate === pathname);
  if (!path || hash.length < 2) return false;
  setOpened({ path, values: Object.fromEntries(new URLSearchParams(hash.slice(1))) });
  return true;
};

export const linkValuesOf = (path: LinkPath): LinkValues =>
  opened?.path === path ? opened.values : NO_VALUES;

export const forgetLink = (): void => setOpened(undefined);

export const onLinkChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

type AddressBar = Pick<Window, 'location' | 'history' | 'addEventListener'>;

export const moveLinkValuesOutOfAddress = (target: AddressBar = window): void => {
  const move = () => {
    const { pathname, search } = target.location;
    if (openLink(target.location))
      target.history.replaceState(target.history.state, '', `${pathname}${search}`);
  };
  move();
  target.addEventListener('hashchange', move);
};

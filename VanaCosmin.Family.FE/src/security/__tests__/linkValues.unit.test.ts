import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  forgetLink,
  linkValuesOf,
  moveLinkValuesOutOfAddress,
  onLinkChange,
  openLink,
} from '../linkValues';

afterEach(forgetLink);

describe('openLink', () => {
  it.each([
    '/confirm-email',
    '/reset-password',
    '/settings/account/confirm-email',
    '/families/invitations',
  ] as const)('keeps the values of %s for that page only', (pathname) => {
    expect(openLink({ pathname, hash: '#userId=u1&token=a%2Bb%2Fc%3D' })).toBe(true);

    expect(linkValuesOf(pathname)).toEqual({ userId: 'u1', token: 'a+b/c=' });
    expect(
      linkValuesOf(pathname === '/confirm-email' ? '/reset-password' : '/confirm-email'),
    ).toEqual({});
  });

  it.each([
    { pathname: '/reset-password', hash: '' },
    { pathname: '/reset-password', hash: '#' },
    { pathname: '/items', hash: '#token=t' },
    { pathname: '/families/invitations/other', hash: '#token=t' },
  ])('leaves %j alone', (address) => {
    expect(openLink(address)).toBe(false);
    expect(linkValuesOf('/reset-password')).toEqual({});
  });

  it('keeps an opened link when a page without values is visited', () => {
    openLink({ pathname: '/families/invitations', hash: '#token=t' });

    openLink({ pathname: '/families/invitations', hash: '' });

    expect(linkValuesOf('/families/invitations')).toEqual({ token: 't' });
  });

  it('returns the same object until another link is opened', () => {
    openLink({ pathname: '/reset-password', hash: '#token=first' });

    expect(linkValuesOf('/reset-password')).toBe(linkValuesOf('/reset-password'));
    expect(linkValuesOf('/confirm-email')).toBe(linkValuesOf('/confirm-email'));
  });

  it('tells the page about another link until it stops listening', () => {
    const listener = vi.fn();
    const stop = onLinkChange(listener);

    openLink({ pathname: '/reset-password', hash: '#token=second' });
    stop();
    openLink({ pathname: '/reset-password', hash: '#token=third' });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(linkValuesOf('/reset-password').token).toBe('third');
  });
});

describe('moveLinkValuesOutOfAddress', () => {
  const addressBar = (pathname: string, search: string, hash: string) => {
    const location = { pathname, search, hash } as Location;
    const replaceState = vi.fn();
    const addEventListener = vi.fn<(type: string, listener: () => void) => void>();
    const history = { state: { idx: 0 }, replaceState } as unknown as History;
    moveLinkValuesOutOfAddress({ location, history, addEventListener });
    return { location, replaceState, addEventListener };
  };

  it('replaces the address by one without the values', () => {
    const { replaceState } = addressBar('/reset-password', '?a=1', '#userId=u&token=t');

    expect(replaceState).toHaveBeenCalledExactlyOnceWith({ idx: 0 }, '', '/reset-password?a=1');
    expect(linkValuesOf('/reset-password')).toEqual({ userId: 'u', token: 't' });
  });

  it('does not touch other addresses', () => {
    expect(addressBar('/items', '', '#top').replaceState).not.toHaveBeenCalled();
    expect(addressBar('/reset-password', '', '').replaceState).not.toHaveBeenCalled();
  });

  it('takes a link that is opened in the same page', () => {
    const { location, replaceState, addEventListener } = addressBar('/reset-password', '', '');
    const [type, onHashChange] = addEventListener.mock.calls[0];
    location.hash = '#userId=u&token=later';

    onHashChange();

    expect(type).toBe('hashchange');
    expect(replaceState).toHaveBeenCalledExactlyOnceWith({ idx: 0 }, '', '/reset-password');
    expect(linkValuesOf('/reset-password').token).toBe('later');
  });
});

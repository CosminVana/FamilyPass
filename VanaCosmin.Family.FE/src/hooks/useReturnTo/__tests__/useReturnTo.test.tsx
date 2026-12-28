import { renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { DEFAULT_RETURN_TO, returnToSearch, safeReturnTo, useReturnTo } from '../useReturnTo';

describe('safeReturnTo', () => {
  it.each(['/items', '/items/123/edit', '/items?vault=1&filter=favorites', '/settings#keys'])(
    'keeps the in-app path %s',
    (path) => {
      expect(safeReturnTo(path)).toBe(path);
    },
  );

  it.each([
    null,
    undefined,
    '',
    'items',
    'https://evil.example/items',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
  ])('replaces %j with /items (no open redirect)', (value) => {
    expect(safeReturnTo(value)).toBe(DEFAULT_RETURN_TO);
  });
});

describe('returnToSearch', () => {
  it('encodes the path and its query', () => {
    expect(returnToSearch('/items/1', '?tab=history')).toBe(
      '?returnTo=%2Fitems%2F1%3Ftab%3Dhistory',
    );
  });
});

describe('useReturnTo', () => {
  const render = (url: string) =>
    renderHook(() => useReturnTo(), {
      wrapper: ({ children }: PropsWithChildren) => (
        <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
      ),
    }).result.current;

  it('reads and validates the returnTo parameter', () => {
    expect(render(`/unlock${returnToSearch('/vaults/2', '?x=1')}`)).toBe('/vaults/2?x=1');
    expect(render('/unlock?returnTo=%2F%2Fevil.example')).toBe('/items');
    expect(render('/unlock')).toBe('/items');
  });
});

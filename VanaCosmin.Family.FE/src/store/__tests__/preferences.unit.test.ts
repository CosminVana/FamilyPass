import { afterEach, expect, it, vi } from 'vitest';

import { api, DEFAULT_PREFERENCES, setupStore } from '~/store';

const load = async (answer: unknown) => {
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(answer)));
  const { data } = await setupStore().dispatch(api.endpoints.preferences.initiate());
  return data;
};

afterEach(() => vi.unstubAllGlobals());

it.each([
  { autoLockMinutes: 1, clipboardClearSeconds: 5 },
  { autoLockMinutes: 240, clipboardClearSeconds: 300 },
])('uses times inside the allowed range: %o', async (saved) => {
  expect(await load(saved)).toEqual(saved);
});

it.each([
  [{ autoLockMinutes: 0, clipboardClearSeconds: 4 }],
  [{ autoLockMinutes: 241, clipboardClearSeconds: 301 }],
  [{ autoLockMinutes: 1e12, clipboardClearSeconds: -1 }],
  [{ autoLockMinutes: '15', clipboardClearSeconds: null }],
  [{ autoLockMinutes: 1.5, clipboardClearSeconds: 30.5 }],
  [{}],
  [null],
])('uses the defaults instead of %o', async (saved) => {
  expect(await load(saved)).toEqual(DEFAULT_PREFERENCES);
});

it('judges each time on its own', async () => {
  expect(await load({ autoLockMinutes: 5, clipboardClearSeconds: 9999 })).toEqual({
    autoLockMinutes: 5,
    clipboardClearSeconds: DEFAULT_PREFERENCES.clipboardClearSeconds,
  });
});

import { afterEach, expect, it, vi } from 'vitest';

import { api, setupStore, startSession } from '~/store';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([400, 404, 500])('writes nothing about a %i answer to the console', async (status) => {
  const logged = (['error', 'warn', 'log', 'info', 'debug'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => undefined),
  );
  vi.stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ errors: { '': ['ana@example.com'] } }, { status })),
  );
  const store = setupStore();
  store.dispatch(startSession('token'));

  const { isError } = await store.dispatch(api.endpoints.vaults.initiate());

  expect(isError).toBe(true);
  logged.forEach((spy) => expect(spy).not.toHaveBeenCalled());
});

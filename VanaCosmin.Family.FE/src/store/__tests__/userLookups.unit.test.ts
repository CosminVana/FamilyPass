import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, setupStore } from '../store';

const FRESH = { subscribe: false, forceRefetch: true };
const person = { userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', email: 'bob@example.com' };

const slowServer = () =>
  vi.fn(
    (request: Request) =>
      new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(Response.json(person)), 50);
        request.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  );

afterEach(() => vi.unstubAllGlobals());

describe('looking up a person', () => {
  it.each([
    ['by ID', () => api.endpoints.userKeys.initiate(person.userId, FRESH)],
    ['by email', () => api.endpoints.lookupUser.initiate(person.email, FRESH)],
  ])('answers both callers when two lookups %s overlap', async (_, lookup) => {
    vi.stubGlobal('fetch', slowServer());
    const { dispatch } = setupStore();

    const answers = await Promise.all([dispatch(lookup()).unwrap(), dispatch(lookup()).unwrap()]);

    expect(answers).toEqual([person, person]);
  });

  it('asks the server again every time', async () => {
    const server = slowServer();
    vi.stubGlobal('fetch', server);
    const { dispatch } = setupStore();
    const lookup = () => dispatch(api.endpoints.userKeys.initiate(person.userId, FRESH)).unwrap();

    await lookup();
    await lookup();

    expect(server).toHaveBeenCalledTimes(2);
  });
});

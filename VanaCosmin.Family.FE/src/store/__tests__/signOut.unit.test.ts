import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import {
  finishSignOut,
  followOtherTabs,
  getAccessToken,
  restoreSession,
  setupStore,
  signOut,
  signOutSettled,
  startSession,
} from '~/store';
import { resetAuth } from '~/store/auth';
import { unlockTestKeyRing } from '~/test/crypto';

const answers: ((response: Response | Error) => void)[] = [];
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
  () =>
    new Promise((resolve, reject) => {
      answers.push((answer) => (answer instanceof Error ? reject(answer) : resolve(answer)));
    }),
);
const noContent = () => new Response(null, { status: 204 });

const signedInStore = async () => {
  const store = setupStore();
  store.dispatch(startSession('token'));
  await unlockTestKeyRing();
  return store;
};

let otherTab: BroadcastChannel;
let heard: unknown[];
const deliver = () => vi.waitFor(() => expect(heard.length).toBeGreaterThan(0));

beforeEach(() => {
  answers.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  heard = [];
  otherTab = new BroadcastChannel('family-vault-tabs');
  otherTab.onmessage = ({ data }: MessageEvent<unknown>) => heard.push(data);
});

afterEach(() => {
  otherTab.close();
  vi.unstubAllGlobals();
});

describe('signing out', () => {
  it('locks, forgets the token and tells the other tabs before the server answers', async () => {
    const store = await signedInStore();

    const finished = store.dispatch(signOut());

    expect(keyRing.isUnlocked()).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(store.getState().auth).toEqual({ status: 'signedOut' });
    await deliver();
    expect(heard).toEqual(['signedOut']);

    answers[0](noContent());
    await finished;
    expect(store.getState().auth).toEqual({ status: 'signedOut' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/auth\/logout$/);
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', keepalive: true });
    expect(init?.headers).toEqual({ 'X-Requested-With': 'XMLHttpRequest' });
  });

  it.each([
    ['the server cannot be reached', new TypeError('Failed to fetch')],
    ['the server fails', new Response(null, { status: 500 })],
  ])('says so when %s, and can be tried again', async (_, answer) => {
    const store = await signedInStore();
    const finished = store.dispatch(signOut());
    answers[0](answer);
    await finished;

    expect(store.getState().auth).toEqual({ status: 'signedOut', notice: 'signOutUnconfirmed' });

    const retried = store.dispatch(finishSignOut());
    answers[1](noContent());
    await retried;
    expect(store.getState().auth).toEqual({ status: 'signedOut' });
  });

  it('keeps the warning when a request that was still running fails afterwards', async () => {
    const store = await signedInStore();
    const finished = store.dispatch(signOut());
    answers[0](new TypeError('Failed to fetch'));
    await finished;

    store.dispatch(resetAuth());

    expect(store.getState().auth.notice).toBe('signOutUnconfirmed');
  });

  it('does not warn somebody who has signed in again', async () => {
    const store = await signedInStore();
    const finished = store.dispatch(signOut());
    store.dispatch(startSession('new-token'));

    answers[0](new TypeError('Failed to fetch'));
    await finished;

    expect(store.getState().auth).toEqual({ status: 'signedIn' });
  });

  it('lets a new sign-in wait until the old session is gone', async () => {
    const store = await signedInStore();
    void store.dispatch(signOut());
    let settled = false;
    const waiting = signOutSettled().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    answers[0](noContent());
    await waiting;

    expect(settled).toBe(true);
    await signOutSettled();
  });

  it('ignores a token that a running refresh brings back', async () => {
    const store = await signedInStore();
    const restoring = store.dispatch(restoreSession());
    const finished = store.dispatch(signOut());

    answers[0](Response.json({ accessToken: 'late-token', expiresIn: 600, tokenType: 'Bearer' }));
    answers[1](noContent());
    await Promise.all([restoring, finished]);

    expect(getAccessToken()).toBeNull();
    expect(store.getState().auth.status).toBe('signedOut');
  });
});

describe('following the other tabs', () => {
  it('locks and signs out with them, and ignores anything else', async () => {
    const store = await signedInStore();
    followOtherTabs(store.dispatch);

    otherTab.postMessage('something else');
    otherTab.postMessage({ type: 'signedOut' });
    otherTab.postMessage('locked');
    await vi.waitFor(() => expect(keyRing.isUnlocked()).toBe(false));
    expect(store.getState().auth.status).toBe('signedIn');

    await unlockTestKeyRing();
    otherTab.postMessage('signedOut');
    await vi.waitFor(() => expect(store.getState().auth.status).toBe('signedOut'));
    expect(keyRing.isUnlocked()).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(heard).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

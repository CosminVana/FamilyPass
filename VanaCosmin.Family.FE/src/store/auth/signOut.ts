import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';

import { apiUrl, REQUESTED_WITH_HEADER } from './refresh';
import { endSession } from './session';
import { noticeDismissed, signOutUnconfirmed } from './slice';

type Dispatch = ThunkDispatch<unknown, unknown, UnknownAction>;

const TIMEOUT_MS = 10_000;

const requestSignOut = async (): Promise<boolean> => {
  try {
    const { ok } = await fetch(apiUrl('auth/logout'), {
      method: 'POST',
      credentials: 'include',
      headers: REQUESTED_WITH_HEADER,
      keepalive: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return ok;
  } catch {
    return false;
  }
};

let inFlight: Promise<boolean> | null = null;

export const signOutSettled = async (): Promise<void> => {
  await inFlight;
};

export const finishSignOut = () => async (dispatch: Dispatch) => {
  inFlight ??= requestSignOut().finally(() => {
    inFlight = null;
  });
  dispatch((await inFlight) ? noticeDismissed() : signOutUnconfirmed());
};

export const signOut =
  () =>
  (dispatch: Dispatch): Promise<void> => {
    dispatch(endSession());
    return dispatch(finishSignOut());
  };

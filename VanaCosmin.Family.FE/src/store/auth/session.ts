import type { Dispatch } from '@reduxjs/toolkit';

import { keyRing } from '~/crypto';
import { listenToOtherTabs, tellOtherTabs } from '~/security/otherTabs';
import { discardPendingUnlock } from '~/security/sessionSecrets';

import { refreshAccessToken } from './refresh';
import { resetAuth, signedIn } from './slice';
import { setAccessToken } from './tokenStore';

export const startSession = (accessToken: string) => (dispatch: Dispatch) => {
  setAccessToken(accessToken);
  dispatch(signedIn());
};

export const endSession = () => (dispatch: Dispatch) => {
  dispatch(resetAuth());
  tellOtherTabs('signedOut');
};

export const followOtherTabs = (dispatch: Dispatch) =>
  listenToOtherTabs({
    locked: () => {
      discardPendingUnlock();
      keyRing.lock();
    },
    signedOut: () => dispatch(resetAuth()),
  });

export const restoreSession = () => async (dispatch: Dispatch) => {
  const token = await refreshAccessToken();
  dispatch(token ? signedIn() : resetAuth());
};

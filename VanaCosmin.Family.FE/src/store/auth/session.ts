import type { Dispatch } from '@reduxjs/toolkit';

import { refreshAccessToken } from './refresh';
import { resetAuth, signedIn } from './slice';
import { setAccessToken } from './tokenStore';

export const startSession = (accessToken: string) => (dispatch: Dispatch) => {
  setAccessToken(accessToken);
  dispatch(signedIn());
};

export const endSession = () => (dispatch: Dispatch) => {
  setAccessToken(null);
  dispatch(resetAuth());
};

export const restoreSession = () => async (dispatch: Dispatch) => {
  const token = await refreshAccessToken();
  dispatch(token ? signedIn() : resetAuth());
};

import { createSlice } from '@reduxjs/toolkit';

export type SessionStatus = 'unknown' | 'signedIn' | 'signedOut';

export type SessionNotice = 'authKeyRejected';

export type AuthState = {
  status: SessionStatus;
  notice?: SessionNotice;
};

const initialState: AuthState = {
  status: 'unknown',
};

export const authSlice = createSlice({
  name: 'authSlice',
  initialState,
  reducers: {
    signedIn(): AuthState {
      return { status: 'signedIn' };
    },
    resetAuth(): AuthState {
      return { status: 'signedOut' };
    },
    authKeyRejected(state) {
      state.notice = 'authKeyRejected';
    },
    noticeDismissed(state) {
      delete state.notice;
    },
  },
});

export const { signedIn, resetAuth, authKeyRejected, noticeDismissed } = authSlice.actions;

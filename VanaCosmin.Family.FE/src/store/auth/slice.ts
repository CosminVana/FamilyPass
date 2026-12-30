import { createSlice } from '@reduxjs/toolkit';

export type SessionStatus = 'unknown' | 'signedIn' | 'signedOut';

export type SessionNotice = 'authKeyRejected' | 'signOutUnconfirmed';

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
    resetAuth(state): AuthState {
      return state.status === 'signedOut' ? state : { status: 'signedOut' };
    },
    signOutUnconfirmed(state) {
      if (state.status === 'signedOut') state.notice = 'signOutUnconfirmed';
    },
    authKeyRejected(state) {
      state.notice = 'authKeyRejected';
    },
    noticeDismissed(state) {
      delete state.notice;
    },
  },
});

export const { signedIn, resetAuth, signOutUnconfirmed, authKeyRejected, noticeDismissed } =
  authSlice.actions;

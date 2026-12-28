import { act, screen } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import type { SessionStatus } from '~/store';
import { renderWithProviders } from '~/test';
import { makeTestAccount, unlockTestKeyRing } from '~/test/crypto';

import { PublicRoute, SignedInRoute, UnlockedRoute } from '..';

const Where = ({ name }: { name: string }) => {
  const { pathname, search } = useLocation();
  return <h1>{`${name} ${pathname}${search}`}</h1>;
};

const renderGuards = (route: string, status: SessionStatus) =>
  renderWithProviders(
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<Where name="login" />} />
      </Route>
      <Route element={<PublicRoute allowSignedIn />}>
        <Route path="/confirm-email" element={<Where name="confirm" />} />
      </Route>
      <Route element={<SignedInRoute leaveWhenUnlocked />}>
        <Route path="/unlock" element={<Where name="unlock" />} />
      </Route>
      <Route element={<SignedInRoute />}>
        <Route path="/unlock/change-login-password" element={<Where name="A6" />} />
      </Route>
      <Route element={<UnlockedRoute />}>
        <Route path="/items" element={<Where name="items" />} />
        <Route path="/vaults/:id" element={<Where name="vault" />} />
      </Route>
    </Routes>,
    { route, preloadedState: { auth: { status } } },
  );

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

afterEach(() => keyRing.lock());

describe('route guards', () => {
  describe('signed out', () => {
    it('sends unlocked routes to /login, remembering the page', () => {
      renderGuards('/vaults/7?tab=people', 'signedOut');
      expect(heading()).toBe('login /login?returnTo=%2Fvaults%2F7%3Ftab%3Dpeople');
    });

    it('sends /unlock to /login, passing on its returnTo', () => {
      renderGuards('/unlock?returnTo=%2Fitems%2F3', 'signedOut');
      expect(heading()).toBe('login /login?returnTo=%2Fitems%2F3');
    });

    it('sends signed-in-only routes to /login', () => {
      renderGuards('/unlock/change-login-password', 'signedOut');
      expect(heading()).toBe('login /login');
    });

    it('shows public routes', () => {
      renderGuards('/confirm-email?token=t', 'signedOut');
      expect(heading()).toBe('confirm /confirm-email?token=t');
    });
  });

  describe('signed in but locked', () => {
    it('sends unlocked routes to /unlock?returnTo=…', () => {
      renderGuards('/vaults/7', 'signedIn');
      expect(heading()).toBe('unlock /unlock?returnTo=%2Fvaults%2F7');
    });

    it('sends /login on to returnTo (which then asks to unlock)', () => {
      renderGuards('/login?returnTo=%2Fvaults%2F7', 'signedIn');
      expect(heading()).toBe('unlock /unlock?returnTo=%2Fvaults%2F7');
    });

    it('keeps routes that allow a session, and signed-in-only routes', () => {
      renderGuards('/confirm-email', 'signedIn');
      expect(heading()).toBe('confirm /confirm-email');
    });

    it('shows the change password page while locked', () => {
      renderGuards('/unlock/change-login-password', 'signedIn');
      expect(heading()).toBe('A6 /unlock/change-login-password');
    });

    it('returns to the page after unlocking', async () => {
      renderGuards('/vaults/7', 'signedIn');
      expect(heading()).toBe('unlock /unlock?returnTo=%2Fvaults%2F7');

      await act(() => unlockTestKeyRing());

      expect(heading()).toBe('vault /vaults/7');
    });

    it('never follows a returnTo to another origin', async () => {
      renderGuards('/unlock?returnTo=%2F%2Fevil.example', 'signedIn');

      await act(() => unlockTestKeyRing());

      expect(heading()).toBe('items /items');
    });
  });

  describe('signed in and unlocked', () => {
    it('shows unlocked routes', async () => {
      await unlockTestKeyRing();
      renderGuards('/vaults/7', 'signedIn');
      expect(heading()).toBe('vault /vaults/7');
    });

    it('leaves /unlock and /login for /items', async () => {
      await unlockTestKeyRing();
      renderGuards('/unlock', 'signedIn');
      expect(heading()).toBe('items /items');
    });

    it('re-runs the guards on a lock event: the page goes to /unlock with returnTo', async () => {
      await unlockTestKeyRing();
      renderGuards('/vaults/7?tab=people', 'signedIn');
      expect(heading()).toBe('vault /vaults/7?tab=people');

      act(() => keyRing.lock());

      expect(heading()).toBe('unlock /unlock?returnTo=%2Fvaults%2F7%3Ftab%3Dpeople');
    });

    it('a key ring unlocked without a session is not enough', () => {
      keyRing.unlock(makeTestAccount());
      renderGuards('/items', 'signedOut');
      expect(heading()).toBe('login /login?returnTo=%2Fitems');
    });
  });
});

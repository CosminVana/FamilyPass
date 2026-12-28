import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { getLoginPassword } from '~/security/sessionSecrets';
import { getAccessToken, setAccessToken } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { Login } from '../component';

const LOGIN_PASSWORD = 'a long login password';

afterEach(() => setAccessToken(null));

const setup = (route = '/login') =>
  renderWithProviders(<Login />, {
    route,
    routes: [
      { path: '/register', element: <h1>Register stub</h1> },
      { path: '/forgot-password', element: <h1>Forgot password stub</h1> },
    ],
    preloadedState: { auth: { status: 'signedOut' } },
  });

const signIn = async (user: ReturnType<typeof setup>['user'], password = LOGIN_PASSWORD) => {
  await user.type(screen.getByRole('textbox', { name: 'Email' }), 'ana@example.com');
  await user.type(screen.getByLabelText(/^Login password/), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
};

const failWith = (body: Record<string, unknown>, status = 400) =>
  server.use(http.post(`${MOCK_BASE_URL}/auth/login`, () => HttpResponse.json(body, { status })));

describe('Login', () => {
  it('renders the sign-in form with the links to reset and registration', () => {
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Login password/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Forgot login password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('starts an in-memory session and keeps the login password in memory for the reuse check', async () => {
    const { user, store } = setup();

    await signIn(user);

    await waitFor(() => expect(store.getState().auth.status).toBe('signedIn'));
    expect(getAccessToken()).toBe('jwtHeader.payload.signature');
    expect(getLoginPassword()).toBe(LOGIN_PASSWORD);
    expect(JSON.stringify(store.getState())).not.toContain(LOGIN_PASSWORD);
  });

  it('validates the fields before sending anything', async () => {
    const { user, store } = setup();

    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your login password.')).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('signedOut');
  });

  it('shows one generic error for wrong credentials and clears the password', async () => {
    failWith({ isValid: false, errors: { '': ['Invalid username or password'] } });
    const { user, store } = setup();

    await signIn(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email or login password is incorrect.',
    );
    expect(screen.getByLabelText(/^Login password/)).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('ana@example.com');
    expect(store.getState().auth.status).toBe('signedOut');
    expect(getLoginPassword()).toBeUndefined();
  });

  it('tells a locked-out user to wait 15 minutes', async () => {
    failWith({ isValid: false, errors: { LockedOut: ['Too many failed sign-in attempts.'] } });
    const { user } = setup();

    await signIn(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again in 15 minutes.',
    );
  });

  it('asks to confirm the email when it is not confirmed and can resend the link', async () => {
    failWith({ isValid: false, errors: { EmailNotConfirmed: ['Confirm your email address.'] } });
    let resent: unknown;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/confirm-email/resend`, async ({ request }) => {
        resent = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const { user } = setup();

    await signIn(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Confirm your email first.');
    await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));

    expect(
      await screen.findByText(/If ana@example.com is waiting for confirmation/),
    ).toBeInTheDocument();
    expect(resent).toEqual({ email: 'ana@example.com' });
  });

  it('offers no resend for other sign-in problems', async () => {
    failWith({ isValid: false, errors: { '': ['Invalid username or password'] } });
    const { user } = setup();

    await signIn(user);

    await screen.findByRole('alert');
    expect(
      screen.queryByRole('button', { name: 'Resend confirmation email' }),
    ).not.toBeInTheDocument();
  });

  it('reports rate limiting', async () => {
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/login`, () => new HttpResponse(null, { status: 429 })),
    );
    const { user } = setup();

    await signIn(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Wait a minute and try again.');
  });

  it('reports a network failure and lets the user retry', async () => {
    server.use(http.post(`${MOCK_BASE_URL}/auth/login`, () => HttpResponse.error()));
    const { user } = setup();

    await signIn(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Authentication failed. Please try again.',
    );
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('links to registration', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('link', { name: 'Create an account' }));

    expect(screen.getByRole('heading', { name: 'Register stub' })).toBeInTheDocument();
  });

  it('confirms the reset and asks to sign in with the new login password', () => {
    renderWithProviders(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { passwordReset: true } }]}>
        <Login />
      </MemoryRouter>,
      { withRouter: false },
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your login password was changed. Sign in with the new one.',
    );
  });
});

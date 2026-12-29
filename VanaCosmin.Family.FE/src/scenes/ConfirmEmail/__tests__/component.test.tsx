import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { CheckInbox } from '../CheckInbox';
import { ConfirmEmail } from '../ConfirmEmail';

const CONFIRM_URL = `${MOCK_BASE_URL}/auth/confirm-email`;

describe('CheckInbox (after registration)', () => {
  const setup = (state?: { email: string }) =>
    renderWithProviders(
      <MemoryRouter initialEntries={[{ pathname: '/register/confirm-email', state }]}>
        <Routes>
          <Route path="/login" element={<h1>Sign-in page</h1>} />
          <Route path="*" element={<CheckInbox />} />
        </Routes>
      </MemoryRouter>,
      { withRouter: false, preloadedState: { auth: { status: 'signedOut' } } },
    );

  it('names the address, explains the next step and makes the first resend wait', () => {
    setup({ email: 'ana@example.com' });

    expect(screen.getByRole('heading', { level: 1, name: 'Check your inbox' })).toBeInTheDocument();
    expect(screen.getByText(/We sent a confirmation link to ana@example.com/)).toBeInTheDocument();
    expect(screen.getByText(/master password right after you sign in/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('in 60 seconds');
  });

  it('asks for the address when the page was opened without one', () => {
    setup();

    expect(screen.getByText(/We sent you a confirmation link/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Email/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeEnabled();
  });

  it('goes to sign in', async () => {
    const { user } = setup({ email: 'ana@example.com' });

    await user.click(screen.getByRole('link', { name: 'Go to sign in' }));

    expect(screen.getByRole('heading', { name: 'Sign-in page' })).toBeInTheDocument();
  });
});

describe('ConfirmEmail (the emailed link)', () => {
  const setup = (route: string, status: 'signedIn' | 'signedOut' = 'signedOut') =>
    renderWithProviders(<ConfirmEmail />, {
      route,
      preloadedState: { auth: { status } },
    });

  const submit = async (user: ReturnType<typeof setup>['user']) => {
    await user.type(screen.getByLabelText(/Login password/), 'my login password');
    await user.click(screen.getByRole('button', { name: 'Confirm email' }));
  };

  it('confirms with the link values and continues to sign in', async () => {
    let body: unknown;
    server.use(
      http.post(CONFIRM_URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = setup('/confirm-email?userId=user-1&token=a%2Bb%2Fc%3D');
    await submit(user);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Email confirmed' }),
    ).toBeInTheDocument();
    expect(body).toEqual({
      userId: 'user-1',
      token: 'a+b/c=',
      loginPassword: 'my login password',
    });
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('continues to the app when this browser has a session', async () => {
    const { user } = setup('/confirm-email?userId=user-1&token=t', 'signedIn');
    await submit(user);

    expect(await screen.findByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/items');
  });

  it('sends nothing before the login password was submitted', async () => {
    let calls = 0;
    server.use(
      http.post(CONFIRM_URL, () => {
        calls++;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = setup('/confirm-email?userId=user-1&token=t');
    expect(calls).toBe(0);
    await submit(user);
    await screen.findByText('Email confirmed');

    expect(calls).toBe(1);
  });

  it('explains an expired or used link and offers a new one', async () => {
    server.use(
      http.post(CONFIRM_URL, () =>
        HttpResponse.json(
          { isValid: false, errors: { '': ['This link is not valid'] } },
          { status: 400 },
        ),
      ),
    );

    const { user } = setup('/confirm-email?userId=user-1&token=old');
    await submit(user);

    expect(
      await screen.findByRole('heading', { level: 1, name: "This link doesn't work" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Email/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeEnabled();
  });

  it('does not call the API for a link without its values', () => {
    let called = false;
    server.use(
      http.post(CONFIRM_URL, () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    setup('/confirm-email?token=only-a-token');

    expect(
      screen.getByRole('heading', { level: 1, name: "This link doesn't work" }),
    ).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('lets the user retry after a failure', async () => {
    server.use(http.post(CONFIRM_URL, () => HttpResponse.error()));
    const { user } = setup('/confirm-email?userId=user-1&token=t');
    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't confirm your email");
    server.resetHandlers();
    await user.click(screen.getByRole('button', { name: 'Confirm email' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Email confirmed' }),
    ).toBeInTheDocument();
  });
});

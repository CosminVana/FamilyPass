import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { ForgotPassword } from '../component';

const setup = () =>
  renderWithProviders(<ForgotPassword />, {
    route: '/forgot-password',
    preloadedState: { auth: { status: 'signedOut' } },
  });

const request = async (user: ReturnType<typeof setup>['user'], email = 'ana@example.com') => {
  await user.type(screen.getByRole('textbox', { name: 'Email' }), email);
  await user.click(screen.getByRole('button', { name: 'Send reset link' }));
};

describe('ForgotPassword', () => {
  it('explains that only the login password is reset and links to the lost master password page and back to sign in', () => {
    setup();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Reset your login password' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Your vaults aren't affected/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Forgot your master password instead?' }),
    ).toHaveAttribute('href', '/forgot-master-password');
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/login');
  });

  it('validates the email before sending anything', async () => {
    const { user } = setup();

    await request(user, 'not-an-email');

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.queryByText('Check your inbox')).not.toBeInTheDocument();
  });

  it('says "check your inbox" without revealing whether the account exists, then waits before a resend', async () => {
    let body: unknown;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/forgot-password`, async ({ request: incoming }) => {
        body = await incoming.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const { user } = setup();

    await request(user, '  nobody@example.com ');

    expect(await screen.findByText('Check your inbox')).toBeInTheDocument();
    expect(screen.getByText(/If an account exists for nobody@example.com/)).toBeInTheDocument();
    expect(body).toEqual({ email: 'nobody@example.com' });
    expect(screen.getByRole('button', { name: 'Send the link again' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(
      'You can ask for another link in 60 seconds.',
    );
  });

  it.each([
    [429, 'Too many attempts. Wait a minute and try again.'],
    [500, "We couldn't send the request. Try again."],
  ])('reports HTTP %i and lets the user retry', async (status, message) => {
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/forgot-password`, () => HttpResponse.json({}, { status })),
    );
    const { user } = setup();

    await request(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeEnabled();
    expect(screen.queryByText('Check your inbox')).not.toBeInTheDocument();
  });
});

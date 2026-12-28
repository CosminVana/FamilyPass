import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { ResetPassword } from '../component';

const NEW_PASSWORD = 'a brand new login passphrase';
const URL = `${MOCK_BASE_URL}/auth/reset-password`;

const Where = () => {
  const location = useLocation();
  return <p>{`at ${location.pathname} ${JSON.stringify(location.state)}`}</p>;
};

const setup = (route = '/reset-password?userId=user-1&token=the-token') =>
  renderWithProviders(<ResetPassword />, {
    route,
    routes: [{ path: '/login', element: <Where /> }],
    preloadedState: { auth: { status: 'signedOut' } },
  });

const submit = async (
  user: ReturnType<typeof setup>['user'],
  password = NEW_PASSWORD,
  confirmation = password,
) => {
  await user.type(screen.getByLabelText(/^New login password/), password);
  await user.type(screen.getByLabelText(/^Confirm new login password/), confirmation);
  await user.click(screen.getByRole('button', { name: 'Set new login password' }));
};

describe('ResetPassword', () => {
  it('asks for the new login password and says every device is signed out', () => {
    setup();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Choose a new login password' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Every device is signed out/)).toBeInTheDocument();
  });

  it.each([
    ['/reset-password'],
    ['/reset-password?token=the-token'],
    ['/reset-password?userId=user-1'],
  ])('offers a new link when %s is missing its values', (route) => {
    setup(route);

    expect(
      screen.getByRole('heading', { level: 1, name: "This link doesn't work" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.queryByLabelText(/^New login password/)).not.toBeInTheDocument();
  });

  it('validates length and confirmation before sending anything', async () => {
    let sent = false;
    server.use(
      http.post(URL, () => {
        sent = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = setup();

    await submit(user, 'too short', 'different');

    expect(
      await screen.findByText('Use at least 12 characters for your login password.'),
    ).toBeInTheDocument();
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
    expect(sent).toBe(false);
  });

  it('resets the password with the link values and goes to sign in with a confirmation', async () => {
    let body: unknown;
    server.use(
      http.post(URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = setup();

    await submit(user);

    expect(await screen.findByText('at /login {"passwordReset":true}')).toBeInTheDocument();
    expect(body).toEqual({ userId: 'user-1', token: 'the-token', newPassword: NEW_PASSWORD });
  });

  it('offers a new link when the token is expired or already used', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          { isValid: false, errors: { '': ['This link is not valid.'] } },
          { status: 400 },
        ),
      ),
    );
    const { user } = setup();

    await submit(user);

    expect(
      await screen.findByRole('heading', { level: 1, name: "This link doesn't work" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument();
  });

  it('shows the server message when it refuses the new password and keeps the form', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          { isValid: false, errors: { NewPassword: ['This password appeared in a data breach.'] } },
          { status: 400 },
        ),
      ),
    );
    const { user } = setup();

    await submit(user);

    expect(await screen.findByText('This password appeared in a data breach.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set new login password' })).toBeEnabled();
  });

  it.each([
    [429, 'Too many attempts. Wait a minute and try again.'],
    [500, "The login password couldn't be changed. Try again."],
  ])('reports HTTP %i', async (status, message) => {
    server.use(http.post(URL, () => HttpResponse.json({}, { status })));
    const { user } = setup();

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});

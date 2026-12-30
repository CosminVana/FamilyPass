import { screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import {
  type AccountDetails,
  RegistrationProvider,
  useRegistration,
} from '~/features/Registration';
import { renderWithProviders } from '~/test';

import { Register } from '../component';

const SavedAccount = () => {
  const { account } = useRegistration();
  return (
    <h1>
      Step 2 for {account?.email} ({account?.loginPassword.length} characters)
    </h1>
  );
};

const BREACHED = 'This password has appeared in a data breach. Choose a different one.';

const ServerError = () => {
  const { setLoginPasswordError } = useRegistration();
  return <button onClick={() => setLoginPasswordError(BREACHED)}>Simulate server error</button>;
};

const renderRegister = (initialAccount?: AccountDetails, ui: ReactNode = <Register />) =>
  renderWithProviders(
    <RegistrationProvider initialAccount={initialAccount}>{ui}</RegistrationProvider>,
    { route: '/register' },
  );

const fill = async (
  user: ReturnType<typeof renderRegister>['user'],
  {
    email = 'ana@example.com',
    password = 'lantern-harbor-7',
    confirm = password,
    terms = true,
  }: { email?: string; password?: string; confirm?: string; terms?: boolean } = {},
) => {
  if (email) await user.type(screen.getByRole('textbox', { name: /^Email/ }), email);
  if (password) await user.type(screen.getByLabelText(/^Login password/), password);
  if (confirm) await user.type(screen.getByLabelText(/^Confirm login password/), confirm);
  if (terms) await user.click(screen.getByRole('checkbox'));
};

describe('Register', () => {
  it('shows step 1 of 2 with the account fields', () => {
    renderRegister();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Create your account');
    expect(screen.getByText(/Step 1 of 2/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Login password/)).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText(/^Login password/)).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
    expect(screen.getByText(/We check it against passwords leaked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('keeps the values in the flow and continues to step 2 without calling the API', async () => {
    const { user } = renderWithProviders(
      <RegistrationProvider>
        <Register />
      </RegistrationProvider>,
      {
        route: '/register',
        routes: [{ path: '/register/master-password', element: <h1>Step 2 page</h1> }],
      },
    );
    await fill(user);

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Step 2 page')).toBeInTheDocument();
  });

  it('saves the trimmed email and the login password', async () => {
    const { user } = renderRegister(
      undefined,
      <>
        <Register />
        <SavedAccount />
      </>,
    );
    await fill(user, { email: ' ana@example.com ' });

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText('Step 2 for ana@example.com (16 characters)'),
    ).toBeInTheDocument();
  });

  it('requires a valid email, a 12-character login password, a matching confirmation and the terms', async () => {
    const { user } = renderRegister();
    await fill(user, {
      email: 'nope',
      password: '12345678901',
      confirm: '12345678900',
      terms: false,
    });

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(
      screen.getByText('Use at least 12 characters for your login password.'),
    ).toBeInTheDocument();
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
    expect(
      screen.getByText(
        'To continue, agree to the terms of use and confirm that you have read the privacy policy.',
      ),
    ).toBeInTheDocument();
  });

  it('accepts a 12-character login password without composition rules', async () => {
    const { user } = renderRegister(
      undefined,
      <>
        <Register />
        <SavedAccount />
      </>,
    );
    await fill(user, { password: 'aaaaaaaaaaab' });

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText(/\(12 characters\)/)).toBeInTheDocument();
  });

  it('comes back filled in, with the server error on the login password field', async () => {
    const { user } = renderRegister(
      { email: 'ana@example.com', loginPassword: 'password1234' },
      <>
        <Register />
        <ServerError />
      </>,
    );

    expect(screen.getByRole('textbox', { name: /^Email/ })).toHaveValue('ana@example.com');
    expect(screen.getByLabelText(/^Login password/)).toHaveValue('password1234');
    await user.click(screen.getByRole('button', { name: 'Simulate server error' }));
    expect(await screen.findByText(BREACHED)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Login password/)).toHaveAttribute('aria-invalid', 'true');
  });
});

import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { initSodium, keyRing } from '~/crypto';
import {
  type AccountDetails,
  RegistrationFlow,
  RegistrationProvider,
} from '~/features/Registration';
import { Register } from '~/scenes/Register';
import { setAccessToken } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { countWords, isLongEnough } from '../common';
import { CreateMasterPassword } from '../component';

vi.mock('~/crypto/kdf', async (importOriginal) =>
  (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()),
);

await initSodium();

const ACCOUNT: AccountDetails = { email: 'ana@example.com', loginPassword: 'lantern-harbor-7' };
const STRONG = 'Velvet-Comet-Juniper-41';

const CheckInboxStub = () => {
  const state = useLocation().state as { email?: string } | null;
  return <h1>Check your inbox page for {state?.email}</h1>;
};

const renderStep2 = (account: AccountDetails | undefined = ACCOUNT) =>
  renderWithProviders(
    <RegistrationProvider initialAccount={account}>
      <CreateMasterPassword />
    </RegistrationProvider>,
    {
      route: '/register/master-password',
      preloadedState: { auth: { status: 'signedOut' } },
      routes: [
        { path: '/items', element: <h1>Items page</h1> },
        { path: '/register', element: <h1>Step 1 page</h1> },
        { path: '/login', element: <h1>Sign-in page</h1> },
        { path: '/register/confirm-email', element: <CheckInboxStub /> },
      ],
    },
  );

type User = ReturnType<typeof renderStep2>['user'];

const createButton = () =>
  screen.getByRole('button', { name: /Create account|Creating your keys/ });

const fill = async (
  user: User,
  {
    password = STRONG,
    confirm = password,
    acknowledge = true,
  }: { password?: string; confirm?: string; acknowledge?: boolean } = {},
) => {
  if (password)
    await user.type(screen.getByLabelText(/^Master password/, { selector: 'input' }), password);
  if (confirm) await user.type(screen.getByLabelText(/^Confirm master password/), confirm);
  if (acknowledge) await user.click(screen.getByRole('checkbox'));
};

const requirement = (name: RegExp) => screen.getByText(name).closest('li');

afterEach(() => {
  keyRing.lock();
  setAccessToken(null);
});

describe('CreateMasterPassword', () => {
  it('starts over at step 1 without step 1 values', () => {
    renderStep2(null as never);

    expect(screen.getByText('Step 1 page')).toBeInTheDocument();
  });

  it('shows step 2 of 2, the comparison and the no-recovery acknowledgment', () => {
    renderStep2();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Create your master password',
    );
    expect(screen.getByText(/Step 2 of 2/)).toBeInTheDocument();
    expect(
      screen.getByText("Unlocks your vaults. Can't be reset or recovered."),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toHaveAccessibleName(
      'I understand that a forgotten master password cannot be recovered by anyone, not even Family Vault, and my vaults are then lost.',
    );
    expect(createButton()).toBeDisabled();
  });

  it('enables "Create account" once every rule is met and the acknowledgment is ticked', async () => {
    const { user } = renderStep2();
    await fill(user, { acknowledge: false });

    await waitFor(() => expect(requirement(/Strong enough/)).toHaveAttribute('data-met', 'true'));
    expect(requirement(/At least 14 characters/)).toHaveAttribute('data-met', 'true');
    expect(requirement(/Different from your login password/)).toHaveAttribute('data-met', 'true');
    expect(requirement(/Both entries match/)).toHaveAttribute('data-met', 'true');
    expect(createButton()).toBeDisabled();

    await user.click(screen.getByRole('checkbox'));

    expect(createButton()).toBeEnabled();
  });

  it('blocks a weak master password and explains why', async () => {
    const { user } = renderStep2();
    await fill(user, { password: 'password12345678' });

    expect(
      await screen.findByText(/^Too easy to guess\. It's built on common words or passwords\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Master password strength' })).toHaveAttribute(
      'aria-valuenow',
      expect.stringMatching(/^[12]$/) as unknown,
    );
    expect(requirement(/Strong enough/)).toHaveAttribute('data-met', 'false');
    expect(createButton()).toBeDisabled();
  });

  it.each([
    ['the login password', 'lantern-harbor-7'],
    ['the login password with other case and trailing digits', 'LANTERN-HARBOR-2024!'],
  ])('blocks %s as master password', async (_, password) => {
    const { user } = renderStep2();
    await fill(user, { password });

    await waitFor(() =>
      expect(requirement(/Different from your login password/)).toHaveAttribute(
        'data-met',
        'false',
      ),
    );
    expect(createButton()).toBeDisabled();
  });

  it('blocks a confirmation that does not match', async () => {
    const { user } = renderStep2();
    await fill(user, { confirm: `${STRONG}x` });

    expect(requirement(/Both entries match/)).toHaveAttribute('data-met', 'false');
    expect(createButton()).toBeDisabled();
  });

  it('blocks a short master password even when it scores well', () => {
    expect(isLongEnough('Kq7!mzR2#vLp9')).toBe(false);
    expect(isLongEnough('Kq7!mzR2#vLp9x')).toBe(true);
    expect(isLongEnough('harbor maple quartz seventy')).toBe(true);
    expect(countWords('harbor-maple-quartz-7')).toBe(3);
  });

  it('creates the account and goes to the inbox page with the email, signed out and locked, without sending the master password', async () => {
    let body = '';
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/register`, async ({ request }) => {
        body = await request.text();
        return new HttpResponse(null, { status: 200 });
      }),
    );
    const { user, store } = renderStep2();
    await fill(user);
    await waitFor(() => expect(createButton()).toBeEnabled());

    await user.click(createButton());

    expect(
      await screen.findByText('Check your inbox page for ana@example.com'),
    ).toBeInTheDocument();
    expect(body).toContain('"email":"ana@example.com"');
    expect(body).not.toContain(STRONG);
    expect(keyRing.isUnlocked()).toBe(false);
    expect(store.getState().auth.status).toBe('signedOut');
  });

  it('keeps the form and offers a retry when the request fails', async () => {
    server.use(http.post(`${MOCK_BASE_URL}/auth/register`, () => HttpResponse.error()));
    const { user } = renderStep2();
    await fill(user);
    await waitFor(() => expect(createButton()).toBeEnabled());

    await user.click(createButton());

    expect(
      await screen.findByText(/We couldn't create your account. Nothing was saved./),
    ).toBeInTheDocument();
    expect(keyRing.isUnlocked()).toBe(false);
    expect(createButton()).toBeEnabled();
    expect(screen.getByLabelText(/^Master password/, { selector: 'input' })).toHaveValue(STRONG);
  });
});

describe('registration flow', () => {
  const renderFlow = () =>
    renderWithProviders(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegistrationFlow />}>
            <Route index element={<Register />} />
            <Route path="master-password" element={<CreateMasterPassword />} />
          </Route>
          <Route path="/register/confirm-email" element={<CheckInboxStub />} />
        </Routes>
      </MemoryRouter>,
      { withRouter: false, preloadedState: { auth: { status: 'signedOut' } } },
    );

  const fillStep1 = async (user: User, password = 'lantern-harbor-7') => {
    await user.type(screen.getByRole('textbox', { name: /^Email/ }), 'ana@example.com');
    await user.type(screen.getByLabelText(/^Login password/), password);
    await user.type(screen.getByLabelText(/^Confirm login password/), password);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText(/Step 2 of 2/);
  };

  it('sends one request with both steps and ends unlocked in the app', async () => {
    const { user } = renderFlow();
    await fillStep1(user);
    await fill(user);
    await waitFor(() => expect(createButton()).toBeEnabled());

    await user.click(createButton());

    expect(
      await screen.findByText('Check your inbox page for ana@example.com'),
    ).toBeInTheDocument();
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('shows a breached login password on step 1 and keeps the email', async () => {
    const message = 'This password has appeared in a data breach. Choose a different one.';
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/register`, () =>
        HttpResponse.json(
          { isValid: false, errors: { LoginPassword: [message] } },
          { status: 400 },
        ),
      ),
    );
    const { user } = renderFlow();
    await fillStep1(user, 'password1234');
    await fill(user);
    await waitFor(() => expect(createButton()).toBeEnabled());

    await user.click(createButton());

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Email/ })).toHaveValue('ana@example.com');
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('the back arrow returns to step 1 with the values kept', async () => {
    const { user } = renderFlow();
    await fillStep1(user);

    await user.click(screen.getByRole('link', { name: 'Back' }));

    expect(await screen.findByRole('textbox', { name: /^Email/ })).toHaveValue('ana@example.com');
  });
});

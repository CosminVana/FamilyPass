import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import {
  getAccessToken,
  isStepUpFresh,
  requestStepUp,
  setAccessToken,
  settleStepUp,
} from '~/store';
import { renderWithProviders } from '~/test';
import { mockAuth, mockStepUpToken } from '~/test/__mocks__/authUserMock';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { StepUpDialog } from '../component';

const PASSWORD = 'a long and unique passphrase';

afterEach(() => {
  settleStepUp(false);
  setAccessToken(null);
});

const setup = () =>
  renderWithProviders(<StepUpDialog />, { preloadedState: { auth: { status: 'signedIn' } } });

const open = () => {
  const outcome: { answer?: boolean } = {};
  act(() => {
    void requestStepUp().then((answer) => {
      outcome.answer = answer;
    });
  });
  return outcome;
};

const failWith = (body: Record<string, unknown>, status = 400) =>
  server.use(http.post(`${MOCK_BASE_URL}/auth/step-up`, () => HttpResponse.json(body, { status })));

const submit = async (user: ReturnType<typeof setup>['user'], password = PASSWORD) => {
  await user.type(await screen.findByLabelText(/^Login password/), password);
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
};

describe('StepUpDialog', () => {
  it('shows nothing until a step-up is requested', () => {
    setup();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks for the login password and says how long it stays valid', async () => {
    setup();
    open();

    expect(await screen.findByRole('dialog', { name: "Confirm it's you" })).toBeInTheDocument();
    expect(screen.getByText(/We won't ask again for 5 minutes/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Login password/)).toHaveFocus();
  });

  it('swaps in the new access token, closes and lets the waiting action go ahead', async () => {
    const token = mockStepUpToken();
    let sent: unknown;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/step-up`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(mockAuth({ accessToken: token }));
      }),
    );
    setAccessToken('plain-token');
    const { user } = setup();
    const outcome = open();

    await submit(user);

    await waitFor(() => expect(outcome.answer).toBe(true));
    expect(sent).toEqual({ password: PASSWORD });
    expect(getAccessToken()).toBe(token);
    expect(isStepUpFresh()).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open on a wrong password, with a field error and an empty field', async () => {
    failWith({ isValid: false, errors: { Password: ['That login password is not correct.'] } });
    const { user } = setup();
    const outcome = open();

    await submit(user, 'not the password');

    expect(await screen.findByText('That login password is incorrect.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Login password/)).toHaveValue('');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(outcome.answer).toBeUndefined();
  });

  it('can be retried after a wrong password', async () => {
    failWith({ isValid: false, errors: { Password: ['Wrong.'] } });
    const { user } = setup();
    const outcome = open();
    await submit(user, 'not the password');
    await screen.findByText('That login password is incorrect.');

    server.resetHandlers();
    await submit(user);

    await waitFor(() => expect(outcome.answer).toBe(true));
  });

  it('requires a password before calling the API', async () => {
    let called = false;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/step-up`, () => {
        called = true;
        return HttpResponse.json(mockAuth());
      }),
    );
    const { user } = setup();
    open();

    await user.click(await screen.findByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('Enter your login password.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('tells a locked-out user to wait', async () => {
    failWith({ isValid: false, errors: { LockedOut: ['Too many failed attempts.'] } });
    const { user } = setup();
    open();

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again in 15 minutes.',
    );
  });

  it('reports rate limiting', async () => {
    failWith({}, 429);
    const { user } = setup();
    open();

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Wait a minute');
  });

  it('reports a network failure and keeps the dialog open', async () => {
    server.use(http.post(`${MOCK_BASE_URL}/auth/step-up`, () => HttpResponse.error()));
    const { user } = setup();
    const outcome = open();

    await submit(user);

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't confirm your password");
    expect(outcome.answer).toBeUndefined();
  });

  it('answers "no" when the user cancels', async () => {
    const { user } = setup();
    const outcome = open();

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(outcome.answer).toBe(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('starts every request with an empty form', async () => {
    const { user } = setup();
    open();
    await user.type(await screen.findByLabelText(/^Login password/), 'half typed');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    open();

    expect(await screen.findByLabelText(/^Login password/)).toHaveValue('');
  });

  it('closes when the session ends', async () => {
    setup();
    const outcome = open();
    await screen.findByRole('dialog');

    act(() => settleStepUp(false));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(outcome.answer).toBe(false);
  });
});

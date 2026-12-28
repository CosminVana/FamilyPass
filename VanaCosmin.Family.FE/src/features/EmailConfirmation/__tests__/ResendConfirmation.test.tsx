import { act, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { ResendConfirmation } from '../ResendConfirmation';

const RESEND_URL = `${MOCK_BASE_URL}/auth/confirm-email/resend`;

const setup = (props: Parameters<typeof ResendConfirmation>[0] = {}) =>
  renderWithProviders(<ResendConfirmation {...props} />, {
    preloadedState: { auth: { status: 'signedOut' } },
  });

afterEach(() => vi.useRealTimers());

describe('ResendConfirmation', () => {
  it('sends to the known address, says so and waits 60 seconds before the next one', async () => {
    let body: unknown;
    server.use(
      http.post(RESEND_URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const { user } = setup({ email: 'ana@example.com' });

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));

    expect(
      await screen.findByText(/If ana@example.com is waiting for confirmation/),
    ).toBeInTheDocument();
    expect(body).toEqual({ email: 'ana@example.com' });
    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('You can resend the email in 60 seconds.');
  });

  it('counts down from the start when the page just sent an email, then enables the button', () => {
    vi.useFakeTimers();
    setup({ email: 'ana@example.com', waitFirst: true });

    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeDisabled();
    for (let i = 0; i < 60; i++) act(() => vi.advanceTimersByTime(1000));

    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks for the address when it is not known and validates it first', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /Email/ }), ' bo@example.com ');
    await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));

    expect(
      await screen.findByText(/If bo@example.com is waiting for confirmation/),
    ).toBeInTheDocument();
  });

  it.each([
    [429, 'Too many attempts. Wait a minute and try again.'],
    [500, "We couldn't send the email. Try again."],
  ])('reports HTTP %i and lets the user retry', async (status, message) => {
    server.use(http.post(RESEND_URL, () => HttpResponse.json({}, { status })));
    const { user } = setup({ email: 'ana@example.com' });

    await user.click(screen.getByRole('button', { name: 'Resend confirmation email' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Resend confirmation email' })).toBeEnabled();
  });
});

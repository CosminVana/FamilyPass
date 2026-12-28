import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { StepUpDialog } from '~/features/StepUpDialog';
import { isStepUpPending, setAccessToken, settleStepUp } from '~/store';
import { renderWithProviders } from '~/test';
import { mockStepUpToken } from '~/test/__mocks__/authUserMock';

import { useStepUp } from '../useStepUp';

afterEach(() => {
  settleStepUp(false);
  setAccessToken(null);
});

const Sensitive = ({ onRun }: { onRun: () => void }) => {
  const { requireStepUp } = useStepUp();

  return (
    <button
      type="button"
      onClick={async () => {
        if (await requireStepUp()) onRun();
      }}
    >
      Do it
    </button>
  );
};

const setup = (onRun: () => void) =>
  renderWithProviders(
    <>
      <Sensitive onRun={onRun} />
      <StepUpDialog />
    </>,
    { preloadedState: { auth: { status: 'signedIn' } } },
  );

describe('useStepUp', () => {
  it('runs the action at once, without a dialog, while the step-up is fresh', async () => {
    setAccessToken(mockStepUpToken());
    let runs = 0;
    const { user } = setup(() => (runs += 1));

    await user.click(screen.getByRole('button', { name: 'Do it' }));

    await waitFor(() => expect(runs).toBe(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks for the login password first when there is no fresh step-up, then runs the action', async () => {
    setAccessToken('jwtHeader.payload.signature');
    let runs = 0;
    const { user } = setup(() => (runs += 1));

    await user.click(screen.getByRole('button', { name: 'Do it' }));
    await user.type(
      await screen.findByLabelText(/^Login password/),
      'a long and unique passphrase',
    );
    expect(runs).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(runs).toBe(1));
    expect(isStepUpPending()).toBe(false);
  });

  it('does not run the action when the user cancels', async () => {
    let runs = 0;
    const { user } = setup(() => (runs += 1));

    await user.click(screen.getByRole('button', { name: 'Do it' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(isStepUpPending()).toBe(false));

    expect(runs).toBe(0);
  });

  it('does not ask again within the validity window after a confirmation', async () => {
    let runs = 0;
    const { user } = setup(() => (runs += 1));

    await user.click(screen.getByRole('button', { name: 'Do it' }));
    await user.type(
      await screen.findByLabelText(/^Login password/),
      'a long and unique passphrase',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(runs).toBe(1));

    await user.click(screen.getByRole('button', { name: 'Do it' }));

    await waitFor(() => expect(runs).toBe(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

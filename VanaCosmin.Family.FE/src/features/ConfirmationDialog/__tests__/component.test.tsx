import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '~/test';

import { ConfirmationDialog } from '../component';

describe('ConfirmationDialog', () => {
  it('shows the content and calls the callbacks', async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const { user } = renderWithProviders(
      <ConfirmationDialog open onCancel={onCancel} onConfirm={onConfirm} confirmBtnLabel="Delete">
        Remove it?
      </ConfirmationDialog>,
    );

    expect(screen.getByText('Remove it?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('hides the confirm button without onConfirm and uses the default label otherwise', () => {
    const { rerender } = renderWithProviders(
      <ConfirmationDialog open onCancel={vi.fn()}>
        Info
      </ConfirmationDialog>,
      { withRouter: false },
    );
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();

    rerender(
      <ConfirmationDialog open onCancel={vi.fn()} onConfirm={vi.fn()}>
        Info
      </ConfirmationDialog>,
    );
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });
});

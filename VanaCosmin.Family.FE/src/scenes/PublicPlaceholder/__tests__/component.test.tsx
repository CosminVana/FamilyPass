import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { PublicPlaceholder } from '../component';

describe('PublicPlaceholder', () => {
  it('shows the title and links back to sign in by default', () => {
    renderWithProviders(<PublicPlaceholder title="screenForgotPassword" screen="A7" />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Reset login password' }),
    ).toBeInTheDocument();
    expect(screen.getByText('This screen (A7) is coming in a later update.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/login');
  });

  it('links back to another screen', () => {
    renderWithProviders(
      <PublicPlaceholder title="screenChangeLoginPassword" screen="A6" backTo="/unlock" />,
    );

    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/unlock');
  });
});

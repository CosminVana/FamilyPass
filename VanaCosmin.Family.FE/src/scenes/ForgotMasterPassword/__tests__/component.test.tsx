import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { ForgotMasterPassword } from '../component';

describe('ForgotMasterPassword', () => {
  it('says plainly that the master password cannot be recovered and what the user can still do', () => {
    renderWithProviders(<ForgotMasterPassword />, {
      route: '/forgot-master-password',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(
      screen.getByRole('heading', { level: 1, name: "Your master password can't be recovered" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('My vault stays locked'),
      expect.stringContaining('Shared and family vaults stay with the others'),
      expect.stringContaining("You can't change anything"),
      expect.stringContaining('You can start over'),
    ]);
    expect(screen.queryByRole('button', { name: /reset|recover/i })).not.toBeInTheDocument();
  });

  it('lets a signed-in user try again or sign out', () => {
    renderWithProviders(<ForgotMasterPassword />, {
      route: '/forgot-master-password',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/unlock');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/unlock');
  });

  it('sends a signed-out visitor back to sign in', () => {
    renderWithProviders(<ForgotMasterPassword />, {
      route: '/forgot-master-password',
      preloadedState: { auth: { status: 'signedOut' } },
    });

    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });
});

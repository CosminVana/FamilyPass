import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { SettingRow } from '../component';

describe('SettingRow', () => {
  it('is a link with a description when it has a destination', async () => {
    const { user } = renderWithProviders(
      <ul>
        <SettingRow
          title="Master password"
          description="Unlocks all your vaults."
          icon={<svg />}
          to="/settings/master-password"
        />
      </ul>,
      { routes: [{ path: '/settings/master-password', element: <h1>P3</h1> }] },
    );

    expect(screen.getByText('Unlocks all your vaults.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /Master password/ }));
    expect(screen.getByRole('heading', { name: 'P3' })).toBeInTheDocument();
  });

  it('shows a value and an end control when it is not a link', () => {
    renderWithProviders(
      <ul>
        <SettingRow
          title="Auto-lock"
          value="15 minutes"
          action={<button type="button">Change</button>}
        />
      </ul>,
    );

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('15 minutes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('marks a destructive setting in the text-safe error colour', () => {
    renderWithProviders(
      <ul>
        <SettingRow title="Delete account" danger to="/settings/delete-account" />
      </ul>,
    );

    expect(getComputedStyle(screen.getByText('Delete account')).color).toBe('rgb(198, 40, 40)');
  });
});

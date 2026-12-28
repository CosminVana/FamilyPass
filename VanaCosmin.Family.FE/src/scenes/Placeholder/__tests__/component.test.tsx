import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { Placeholder } from '../component';

describe('Placeholder', () => {
  it('shows the screen title in the app bar and says it is coming', () => {
    renderWithProviders(<Placeholder title="screenVaults" screen="S1" />, { route: '/vaults' });

    expect(screen.getByRole('heading', { level: 1, name: 'Vaults' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Coming soon' })).toBeInTheDocument();
    expect(screen.getByText('This screen (S1) is coming in a later update.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('fills the route parameters into the back link of a detail page', () => {
    renderWithProviders(
      <Routes>
        <Route
          path="/items/:itemId/edit"
          element={<Placeholder title="screenEditItem" screen="V4" backTo="/items/:itemId" />}
        />
      </Routes>,
      { route: '/items/42/edit' },
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Edit item' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/items/42');
  });
});

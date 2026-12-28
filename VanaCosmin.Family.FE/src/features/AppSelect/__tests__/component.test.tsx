import { MenuItem } from '@mui/material';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '~/test';

import { AppSelect } from '../component';

describe('AppSelect', () => {
  it('renders the label and reports the chosen option', async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(
      <AppSelect label="Vault" value="" onChange={onChange}>
        <MenuItem value="personal">My vault</MenuItem>
        <MenuItem value="shared">Shared</MenuItem>
      </AppSelect>,
    );

    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Shared' }));

    expect(screen.getAllByText('Vault').length).toBeGreaterThan(0);
    expect(onChange).toHaveBeenCalledOnce();
  });
});

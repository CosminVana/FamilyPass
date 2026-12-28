import { screen } from '@testing-library/react';
import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { AppDatePicker } from '../component';

describe('AppDatePicker', () => {
  it('renders with a label in DD/MM/YYYY format', () => {
    renderWithProviders(<AppDatePicker label="Expires" value={dayjs('2026-03-09')} />);

    expect(screen.getAllByText('Expires').length).toBeGreaterThan(0);
    expect(screen.getByRole('group', { name: 'Expires' })).toHaveTextContent('09/03/2026');
  });

  it('renders without a label', () => {
    renderWithProviders(<AppDatePicker value={dayjs('2026-12-31')} />);

    expect(screen.getByRole('group')).toHaveTextContent('31/12/2026');
  });
});

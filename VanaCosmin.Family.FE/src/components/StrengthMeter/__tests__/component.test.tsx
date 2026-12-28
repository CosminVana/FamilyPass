import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { type StrengthLevel, StrengthMeter } from '../component';

describe('StrengthMeter', () => {
  it.each<[StrengthLevel, string]>([
    [0, 'Enter a password'],
    [1, 'Weak'],
    [2, 'Fair'],
    [3, 'Good'],
    [4, 'Strong'],
  ])('level %i reads "%s" and fills that many segments', (level, label) => {
    const { container } = renderWithProviders(<StrengthMeter level={level} />);

    const meter = screen.getByRole('meter', { name: 'Password strength' });
    expect(meter).toHaveAttribute('aria-valuenow', String(level));
    expect(meter).toHaveAttribute('aria-valuetext', label);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(container.querySelectorAll('[data-filled="true"]')).toHaveLength(level);
  });

  it('shows a hint and accepts another accessible name', () => {
    renderWithProviders(
      <StrengthMeter
        level={3}
        hint="Would take decades to guess"
        label="Master password strength"
      />,
    );

    expect(screen.getByRole('meter', { name: 'Master password strength' })).toBeInTheDocument();
    expect(screen.getByText('Would take decades to guess')).toBeInTheDocument();
  });
});

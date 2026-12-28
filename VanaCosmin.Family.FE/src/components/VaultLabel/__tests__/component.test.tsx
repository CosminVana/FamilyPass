import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { VaultLabel } from '../component';

describe('VaultLabel', () => {
  it('shows the vault name with a decorative colour swatch', () => {
    const { container } = renderWithProviders(<VaultLabel name="Streaming" hue="ember" />);

    expect(screen.getByText('Streaming')).toBeInTheDocument();
    expect(screen.getByTitle('Streaming')).toBeInTheDocument();
    const swatch = container.querySelector('[data-hue]')!;
    expect(swatch).toHaveAttribute('data-hue', 'ember');
    expect(swatch).toHaveAttribute('aria-hidden', 'true');
    expect(getComputedStyle(swatch).backgroundColor).toBe('rgb(242, 101, 41)');
  });
});

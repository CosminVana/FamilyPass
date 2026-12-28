import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { VaultTile } from '../component';

const tile = (container: HTMLElement) => container.querySelector('[data-hue]')!;

describe('VaultTile', () => {
  it('shows the vault colour and icon, hidden from assistive technology', () => {
    const { container } = renderWithProviders(<VaultTile hue="ember" icon="tv" />);

    expect(tile(container)).toHaveAttribute('data-hue', 'ember');
    expect(tile(container)).toHaveAttribute('data-icon', 'tv');
    expect(tile(container)).toHaveAttribute('aria-hidden', 'true');
    expect(tile(container).querySelector('[data-testid="LiveTvRoundedIcon"]')).not.toBeNull();
  });

  it('falls back to the shared vault icon for an unknown icon', () => {
    const { container } = renderWithProviders(<VaultTile hue="rose" icon="rocket" />);

    expect(tile(container).querySelector('[data-testid="PeopleAltRoundedIcon"]')).not.toBeNull();
  });

  it('shows a warning instead of colour and icon for a vault that failed its checks', () => {
    const { container } = renderWithProviders(<VaultTile hue="rose" icon="tv" blocked size="lg" />);

    expect(tile(container)).toHaveAttribute('data-hue', 'blocked');
    expect(tile(container).querySelector('[data-testid="GppMaybeRoundedIcon"]')).not.toBeNull();
  });
});

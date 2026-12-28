import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '~/test';

import { FavoriteToggle } from '../component';

describe('FavoriteToggle', () => {
  it('adds an item that is not a favorite', async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(<FavoriteToggle isFavorite={false} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('removes a favorite, naming the item when given its title', async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(
      <FavoriteToggle isFavorite onChange={onChange} itemTitle="Netflix" />,
    );

    await user.click(screen.getByRole('button', { name: 'Remove Netflix from favorites' }));
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

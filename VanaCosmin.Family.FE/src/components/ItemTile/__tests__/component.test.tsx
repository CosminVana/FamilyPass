import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';
import { hueFor } from '~/theme';

import { ItemTile } from '../component';

describe('ItemTile', () => {
  it('links to the item and shows title, subtitle and the first letter for logins', async () => {
    const { user, container } = renderWithProviders(
      <ul>
        <ItemTile title="github" subtitle="cvana" type="login" to="/items/1" />
      </ul>,
      { routes: [{ path: '/items/1', element: <h1>Item page</h1> }] },
    );

    expect(screen.getByText('cvana')).toBeInTheDocument();
    const tile = container.querySelector('[data-hue]')!;
    expect(tile).toHaveTextContent('G');
    expect(tile).toHaveAttribute('data-hue', hueFor('github'));

    await user.click(screen.getByRole('link', { name: /github/ }));
    expect(screen.getByRole('heading', { name: 'Item page' })).toBeInTheDocument();
  });

  it('shows an icon for notes and cards, the label, the actions and the selected state', () => {
    const { container } = renderWithProviders(
      <ul>
        <ItemTile
          title="Car insurance"
          type="note"
          hue="slate"
          to="/items/2"
          selected
          label={<span>Car vault</span>}
          actions={<button type="button">Copy password</button>}
        />
      </ul>,
    );

    const tile = container.querySelector('[data-hue]')!;
    expect(tile).toHaveAttribute('data-hue', 'slate');
    expect(tile.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('link', { name: /Car insurance/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getAllByText('Car vault', { exact: true }).length).toBe(2);
    expect(screen.getByRole('button', { name: 'Copy password' })).toBeInTheDocument();
  });
});

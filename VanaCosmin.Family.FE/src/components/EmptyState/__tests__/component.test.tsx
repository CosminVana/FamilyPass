import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { EmptyState } from '../component';

describe('EmptyState', () => {
  it('shows a heading, description, decorative art and actions', () => {
    const { container } = renderWithProviders(
      <EmptyState
        title="No items yet"
        description="Add your first password."
        art={<svg data-art />}
        actions={<button type="button">Add item</button>}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'No items yet' })).toBeInTheDocument();
    expect(screen.getByText('Add your first password.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add item' })).toBeInTheDocument();
    expect(container.querySelector('[data-art]')!.parentElement).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('renders only the title when nothing else is given, at the requested level', () => {
    renderWithProviders(<EmptyState title="Trash is empty." headingLevel="h3" />);

    expect(screen.getByRole('heading', { level: 3, name: 'Trash is empty.' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

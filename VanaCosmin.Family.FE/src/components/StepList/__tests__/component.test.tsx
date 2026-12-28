import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { StepList } from '../component';

describe('StepList', () => {
  it('lists the steps in order, announcing which are done, with their actions', () => {
    renderWithProviders(
      <StepList
        label="Before you delete your account"
        steps={[
          { id: 'mine', title: 'Delete My vault', description: 'Deleted 9 items.', done: true },
          {
            id: 'shared',
            title: 'Delete the shared vaults you own',
            done: false,
            action: <a href="/vaults">Review</a>,
          },
        ]}
      />,
    );

    const list = screen.getByRole('list', { name: 'Before you delete your account' });
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent('Delete My vault (done)');
    expect(first).toHaveAttribute('data-done', 'true');
    expect(first).toHaveTextContent('Deleted 9 items.');
    expect(second).toHaveTextContent('Delete the shared vaults you own (to do)');
    expect(second).toHaveTextContent(/^2/);
    expect(within(second).getByRole('link', { name: 'Review' })).toBeInTheDocument();
  });
});

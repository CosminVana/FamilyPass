import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { ContactStatusChip } from '../component';

describe('ContactStatusChip', () => {
  it.each([
    ['verified', 'Verified'],
    ['notCompared', 'Not compared'],
    ['changed', 'Changed'],
    ['rejected', "Doesn't match"],
  ] as const)('labels %s as "%s"', (status, label) => {
    renderWithProviders(<ContactStatusChip status={status} />);

    expect(screen.getByText(label).closest('[data-status]')).toHaveAttribute('data-status', status);
  });
});

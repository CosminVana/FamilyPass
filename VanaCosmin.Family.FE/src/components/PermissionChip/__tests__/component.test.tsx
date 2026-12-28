import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { PermissionChip, type VaultPermission } from '../component';

describe('PermissionChip', () => {
  it.each<[VaultPermission, string]>([
    ['view', 'Can view'],
    ['edit', 'Can edit'],
    ['manage', 'Manage'],
  ])('labels %s as "%s" with an icon', (permission, label) => {
    const { container } = renderWithProviders(<PermissionChip permission={permission} />);

    expect(screen.getByText(label)).toBeInTheDocument();
    expect(container.querySelector(`[data-permission="${permission}"] svg`)).not.toBeNull();
  });
});

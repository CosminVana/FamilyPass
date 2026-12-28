import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { VaultProblem } from '~/hooks/useVaultSummaries';
import { renderWithProviders } from '~/test';

import { VaultProblemAlert } from '../component';

describe('VaultProblemAlert', () => {
  it.each<[VaultProblem, RegExp]>([
    ['noKey', /doesn't have this vault's key/],
    ['unreadable', /couldn't be decrypted/],
    ['mismatch', /don't match what the server says about its type or owner/],
    ['granterChanged', /Compare fingerprints with them/],
    ['keyRefused', /failed its security checks/],
    ['rollback', /older version of this vault/],
  ])('explains %s as a security warning', (problem, text) => {
    renderWithProviders(<VaultProblemAlert problem={problem} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("This vault can't be used");
    expect(alert).toHaveTextContent(text);
  });

  it.each<[VaultProblem, string]>([
    ['checkingKey', "Checking this vault's key"],
    ['keyCheckFailed', "This vault's key couldn't be checked yet"],
    ['needsApproval', 'Were you expecting this vault?'],
  ])('shows %s without calling the vault unusable', (problem, title) => {
    renderWithProviders(<VaultProblemAlert problem={problem} />);

    expect(screen.getByRole('alert')).toHaveTextContent(title);
    expect(screen.queryByText("This vault can't be used")).not.toBeInTheDocument();
  });
});

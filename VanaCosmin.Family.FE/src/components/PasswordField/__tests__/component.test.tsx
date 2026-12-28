import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '~/test';

import { PasswordField } from '../component';

describe('PasswordField', () => {
  it('hides the value until "Show password" is pressed', async () => {
    const { user } = renderWithProviders(
      <PasswordField label="Secret" defaultValue="hunter2-hunter2" />,
    );
    const input = screen.getByLabelText('Secret', { selector: 'input' });

    expect(input).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('turns off autocorrection and can use the monospaced font', () => {
    renderWithProviders(<PasswordField label="Master password" mono />);
    const input = screen.getByLabelText('Master password', { selector: 'input' });

    expect(input).toHaveAttribute('autocapitalize', 'none');
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(input.style.fontFamily).toContain('Roboto Mono');
  });

  it('disables the toggle with the field', () => {
    renderWithProviders(<PasswordField label="Secret" disabled />);

    expect(screen.getByRole('button', { name: 'Show password' })).toBeDisabled();
  });
});

import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '~/test';

import { charKind } from '../common';
import { SecretText } from '../component';

describe('SecretText', () => {
  it('is masked with a fixed number of dots that does not reveal the length', () => {
    renderWithProviders(<SecretText value="Kq7!" label="password" />);

    const masked = screen.getByRole('img', { name: 'password hidden' });
    expect(masked).toHaveTextContent('•'.repeat(12));
    expect(screen.queryByText('Kq7!')).not.toBeInTheDocument();
  });

  it('toggles reveal, colouring digits and symbols', async () => {
    const { user, container } = renderWithProviders(<SecretText value="Kq7!mz" label="password" />);

    await user.click(screen.getByRole('button', { name: 'Show password' }));

    const hide = screen.getByRole('button', { name: 'Hide password' });
    expect(hide).toHaveAttribute('aria-pressed', 'true');
    const chars = [...container.querySelectorAll('[data-kind]')];
    expect(chars.map((c) => c.textContent).join('')).toBe('Kq7!mz');
    expect(chars.map((c) => c.getAttribute('data-kind'))).toEqual([
      'letter',
      'letter',
      'digit',
      'symbol',
      'letter',
      'letter',
    ]);

    await user.click(hide);
    expect(screen.getByRole('img', { name: 'password hidden' })).toBeInTheDocument();
  });

  it('can be controlled by its parent and hide its own toggle', async () => {
    const onRevealedChange = vi.fn();
    const { user, rerender, container } = renderWithProviders(
      <SecretText value="4826" label="PIN" revealed={false} onRevealedChange={onRevealedChange} />,
    );

    await user.click(screen.getByRole('button', { name: 'Show PIN' }));
    expect(onRevealedChange).toHaveBeenCalledWith(true);
    expect(screen.getByRole('img', { name: 'PIN hidden' })).toBeInTheDocument();

    rerender(<SecretText value="4826" label="PIN" revealed hideToggle maskLength={4} />);
    const revealed = [...container.querySelectorAll('[data-kind]')].map((c) => c.textContent);
    expect(revealed.join('')).toBe('4826');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['7', 'digit'],
    ['a', 'letter'],
    ['Ä', 'letter'],
    [' ', 'letter'],
    ['#', 'symbol'],
    ['_', 'symbol'],
  ])('classifies %j as %s', (char, kind) => {
    expect(charKind(char)).toBe(kind);
  });
});

import { screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { fingerprint, initSodium } from '~/crypto';
import { renderWithProviders } from '~/test';
import { makeTestAccount } from '~/test/crypto';

import { Fingerprint } from '../component';

beforeAll(async () => {
  await initSodium();
});

describe('Fingerprint', () => {
  it('renders the 8 groups of 5 digits of a real fingerprint', () => {
    const alice = makeTestAccount();
    const value = fingerprint(alice.userId, alice.encPublicKey, alice.sigPublicKey);

    renderWithProviders(<Fingerprint value={value} label="Alice's fingerprint" />);

    const groups = within(screen.getByRole('list', { name: "Alice's fingerprint" })).getAllByRole(
      'listitem',
    );
    expect(groups).toHaveLength(8);
    expect(groups.map((g) => g.textContent).join(' ')).toBe(value);
    groups.forEach((group) => expect(group.textContent).toMatch(/^\d{5}$/));
  });

  it('uses Roboto Mono', () => {
    renderWithProviders(
      <Fingerprint value="50391 17264 88015 42937 06158 73420 29846 61573" label="fp" />,
    );

    expect(getComputedStyle(screen.getByRole('list')).fontFamily).toMatch(/Roboto Mono/);
  });
});

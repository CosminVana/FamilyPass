import { screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';

import { initSodium } from '~/crypto';
import { resetRememberedSettings } from '~/features/PasswordGenerator/common';
import { renderWithProviders } from '~/test';

import { Generator } from '../component';

beforeAll(async () => {
  await initSodium();
});

beforeEach(() => {
  resetRememberedSettings();
});

afterEach(async () => {
  await page.viewport(414, 896);
});

const setup = () =>
  renderWithProviders(<Generator />, {
    route: '/generator',
    preloadedState: { auth: { status: 'signedIn' } },
  });

describe('Generator', () => {
  it('shows the generator on its own page with a back arrow to the items on phones', async () => {
    await page.viewport(414, 896);
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Password generator' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'Generated password' }).textContent).toHaveLength(20);
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/items');
    expect(screen.queryByRole('button', { name: 'Use password' })).not.toBeInTheDocument();
  });

  it('is a top-level screen without a back arrow from 600px', async () => {
    await page.viewport(1024, 800);
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Password generator' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Back' })).not.toBeInTheDocument();
  });
});

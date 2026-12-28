import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';

import { renderWithProviders } from '~/test';

import { AuthLayout } from '../component';

const renderLayout = (props: Partial<Parameters<typeof AuthLayout>[0]> = {}) =>
  renderWithProviders(
    <AuthLayout asideTitle="Aside title" asideText="Aside text" {...props}>
      <h1>Form</h1>
    </AuthLayout>,
  );

afterEach(async () => {
  await page.viewport(1280, 800);
});

describe('AuthLayout', () => {
  it('shows the brand panel with the message on md+', async () => {
    await page.viewport(1280, 800);
    renderLayout();

    expect(screen.getByRole('complementary')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Aside title' })).toBeVisible();
    expect(screen.getByText(/Zero-knowledge encryption/)).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Form' })).toBeVisible();
  });

  it('hides the panel on phones and shows the brand in the top bar', async () => {
    await page.viewport(390, 844);
    renderLayout();

    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.getAllByText('Family Vault').filter((el) => el.checkVisibility())).toHaveLength(
      1,
    );
  });

  it('shows the step and a back arrow that can be disabled', () => {
    const { unmount } = renderLayout({
      step: { current: 2, total: 2, name: 'Master password' },
      backTo: '/register',
    });

    expect(screen.getByText(/Step 2 of 2/)).toHaveTextContent('Step 2 of 2: Master password');
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/register');

    unmount();
    renderLayout({ backTo: '/register', backDisabled: true });
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('aria-disabled', 'true');
  });
});

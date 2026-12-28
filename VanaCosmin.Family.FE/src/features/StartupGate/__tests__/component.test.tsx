import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { initSodium } from '~/crypto';
import { renderWithProviders } from '~/test';

import { StartupGate } from '../component';

const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('StartupGate', () => {
  it('shows a loading state and renders the app only after start-up finished', async () => {
    const startUp = deferred();
    renderWithProviders(
      <StartupGate ready={startUp.promise}>
        <h1>The app</h1>
      </StartupGate>,
    );

    expect(screen.getByLabelText('Loading')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'The app' })).not.toBeInTheDocument();

    startUp.resolve();

    expect(await screen.findByRole('heading', { name: 'The app' })).toBeInTheDocument();
  });

  it('renders the app once libsodium is initialized', async () => {
    renderWithProviders(
      <StartupGate ready={initSodium()}>
        <h1>The app</h1>
      </StartupGate>,
    );

    expect(await screen.findByRole('heading', { name: 'The app' })).toBeInTheDocument();
  });

  it('shows a blocking error page, never the app, when start-up fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const startUp = deferred();
    renderWithProviders(
      <StartupGate ready={startUp.promise}>
        <h1>The app</h1>
      </StartupGate>,
    );

    startUp.reject(new Error('WebAssembly is not allowed'));

    expect(
      await screen.findByRole('heading', { name: "Family Vault can't start" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('encryption module');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'The app' })).not.toBeInTheDocument();
    consoleError.mockRestore();
  });
});

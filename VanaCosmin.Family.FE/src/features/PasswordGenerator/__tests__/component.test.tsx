import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { initSodium, loadWordlist } from '~/crypto';
import { cancelClipboardClear } from '~/hooks/useClipboard';
import { renderWithProviders } from '~/test';

import { resetRememberedSettings } from '../common';
import { PasswordGenerator } from '../component';

beforeAll(async () => {
  await initSodium();
  await loadWordlist();
}, 60_000);

beforeEach(() => {
  resetRememberedSettings();
});

afterEach(() => {
  cancelClipboardClear();
  vi.restoreAllMocks();
});

const setup = (props: Parameters<typeof PasswordGenerator>[0] = {}) =>
  renderWithProviders(<PasswordGenerator {...props} />, {
    preloadedState: { auth: { status: 'signedIn' } },
  });

const password = () => screen.getByRole('group', { name: 'Generated password' }).textContent;
const passphrase = () => screen.getByRole('group', { name: 'Generated passphrase' }).textContent;
const slider = (name: string) => screen.getByRole('slider', { name });
const toggle = (name: string) => screen.getByRole('switch', { name });

describe('PasswordGenerator', () => {
  it('shows a 20 character password with all classes, its entropy and a strength', () => {
    setup();

    const value = password();
    expect(value).toHaveLength(20);
    expect(value).toMatch(/[A-Z]/);
    expect(value).toMatch(/[a-z]/);
    expect(value).toMatch(/[0-9]/);
    expect(value).toMatch(/[!@#$%^&*\-_=+?]/);
    expect(screen.getByText('123 bits of entropy')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Generated secret strength' })).toHaveAttribute(
      'aria-valuetext',
      'Strong',
    );
    expect(screen.getByText("Generated on this device. We don't keep a history.")).toBeVisible();
  });

  it('colours digits and symbols differently from letters', () => {
    setup();

    const group = screen.getByRole('group', { name: 'Generated password' });
    const kinds = new Set(
      [...group.querySelectorAll('[data-kind]')].map((el) => el.getAttribute('data-kind')),
    );
    expect(kinds).toEqual(new Set(['letter', 'digit', 'symbol']));
  });

  it('generates a new password on request', async () => {
    const { user } = setup();
    const first = password();

    await user.click(screen.getByRole('button', { name: 'Generate again' }));

    expect(password()).not.toBe(first);
  });

  it('follows the length slider between 8 and 128', async () => {
    const { user } = setup();

    slider('Length').focus();
    await user.keyboard('{End}');
    expect(password()).toHaveLength(128);
    expect(slider('Length')).toHaveAttribute('aria-valuemax', '128');

    await user.keyboard('{Home}');
    expect(password()).toHaveLength(8);
    expect(slider('Length')).toHaveAttribute('aria-valuemin', '8');
  });

  it('honours the switches: only the enabled classes appear', async () => {
    const { user } = setup();

    await user.click(toggle('Symbols'));
    await user.click(toggle('Uppercase'));
    await user.click(toggle('Lowercase'));

    expect(password()).toMatch(/^[2-9]+$/);

    await user.click(toggle('Avoid look-alike characters'));
    expect(toggle('Digits')).toBeChecked();
    expect(toggle('Digits')).toBeDisabled();
    expect(password()).toMatch(/^[0-9]+$/);
  });

  it('re-enables the other switches once a second class is on', async () => {
    const { user } = setup();
    await user.click(toggle('Symbols'));
    await user.click(toggle('Uppercase'));
    await user.click(toggle('Lowercase'));
    expect(toggle('Digits')).toBeDisabled();

    await user.click(toggle('Symbols'));

    expect(toggle('Digits')).toBeEnabled();
    expect(toggle('Symbols')).toBeChecked();
  });

  it('copies the password and says when the clipboard is cleared', async () => {
    const { user } = setup();
    const value = password();

    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(await navigator.clipboard.readText()).toBe(value);
    expect(await screen.findByText(/^Copied\. Clears in 30 s/)).toBeInTheDocument();
  });

  it('switches to a passphrase of the EFF wordlist', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('button', { name: 'Passphrase' }));

    await waitFor(() => expect(passphrase()).toMatch(/^[A-Z][a-z-]*\d?(-[A-Z][a-z-]*\d?){4}$/));
    expect(screen.getByText(/^\d+ bits of entropy$/)).toBeInTheDocument();
    expect(slider('Words')).toHaveAttribute('aria-valuenow', '5');
    expect(slider('Words')).toHaveAttribute('aria-valuemin', '3');
    expect(slider('Words')).toHaveAttribute('aria-valuemax', '12');
  });

  it('applies the passphrase options: word count, separator, capitals and number', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Passphrase' }));
    await waitFor(() => expect(passphrase()).not.toBe(''));

    slider('Words').focus();
    await user.keyboard('{End}');
    expect(passphrase().split('-')).toHaveLength(12);

    await user.click(toggle('Capitalize words'));
    await user.click(toggle('Include a number'));
    expect(passphrase()).toMatch(/^[a-z]+(-[a-z]+){11}$/);

    await user.click(screen.getByRole('combobox', { name: 'Separator' }));
    await user.click(screen.getByRole('option', { name: 'Space' }));
    expect(passphrase()).toMatch(/^[a-z-]+( [a-z-]+){11}$/);
    expect(passphrase()).not.toMatch(/\d/);
  });

  it('shows the entropy of the passphrase', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Passphrase' }));

    expect(await screen.findByText('70 bits of entropy')).toBeInTheDocument();
  });

  it('remembers the options for the session, in memory only', async () => {
    const { user, unmount } = setup();
    slider('Length').focus();
    await user.keyboard('{Home}');
    await user.click(toggle('Symbols'));
    unmount();

    setup();
    expect(slider('Length')).toHaveAttribute('aria-valuenow', '8');
    expect(toggle('Symbols')).not.toBeChecked();
    expect(password()).toHaveLength(8);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('offers Use password only when opened from the item form', async () => {
    const { unmount } = setup();
    expect(screen.queryByRole('button', { name: 'Use password' })).not.toBeInTheDocument();
    unmount();

    const onUse = vi.fn();
    const { user } = setup({ onUse });
    const value = password();
    await user.click(screen.getByRole('button', { name: 'Use password' }));

    expect(onUse).toHaveBeenCalledExactlyOnceWith(value);
  });
});

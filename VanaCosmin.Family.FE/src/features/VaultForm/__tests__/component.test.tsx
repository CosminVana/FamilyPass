import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { VaultActionResult } from '~/hooks/useVaultActions';
import { renderWithProviders } from '~/test';
import { testVaultSummary } from '~/test/items';

import { VaultForm } from '../component';
import { DeleteVaultDialog } from '../DeleteVaultDialog';
import { RenameVaultDialog } from '../RenameVaultDialog';

describe('VaultForm', () => {
  it('needs a name, then submits the trimmed name, colour and icon', async () => {
    const onSubmit = vi.fn<() => Promise<VaultActionResult>>().mockResolvedValue('done');
    const { user } = renderWithProviders(<VaultForm onSubmit={onSubmit} cancelTo="/vaults" />);

    await user.click(screen.getByRole('button', { name: 'Create vault' }));
    expect(await screen.findByText('Enter a name for the vault.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Vault name/), '  Streaming  ');
    await user.click(screen.getByRole('radio', { name: 'Teal' }));
    await user.click(screen.getByRole('button', { name: 'TV and streaming' }));
    await user.click(screen.getByRole('button', { name: 'Create vault' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        { name: 'Streaming', hue: 'teal', icon: 'tv' },
        { people: [], permission: 'Edit', accessEnd: 'never' },
      ),
    );
  });

  it('offers the colours in a fixed order, the first one chosen', () => {
    renderWithProviders(<VaultForm onSubmit={vi.fn()} cancelTo="/vaults" />);

    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual([
      'deep',
      'rose',
      'ember',
      'slate',
      'teal',
      'green',
      'gold',
      'plum',
      'sky',
    ]);
    expect(screen.getByRole('radio', { name: 'Dark blue' })).toBeChecked();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/vaults');
  });

  it('shows why creating failed', async () => {
    const { user } = renderWithProviders(
      <VaultForm onSubmit={() => Promise.resolve('locked')} cancelTo="/vaults" />,
    );

    await user.type(screen.getByLabelText(/Vault name/), 'Streaming');
    await user.click(screen.getByRole('button', { name: 'Create vault' }));

    expect(
      await screen.findByText('The vault is locked. Unlock it and try again.'),
    ).toBeInTheDocument();
  });
});

describe('RenameVaultDialog', () => {
  const vault = testVaultSummary({ name: 'Streaming', hue: 'teal', icon: 'tv' });

  it('starts from the current name, colour and icon and closes once saved', async () => {
    const onSubmit = vi.fn<() => Promise<VaultActionResult>>().mockResolvedValue('done');
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <RenameVaultDialog vault={vault} onClose={onClose} onSubmit={onSubmit} />,
    );

    const name = screen.getByLabelText(/Vault name/);
    expect(name).toHaveValue('Streaming');
    expect(screen.getByRole('radio', { name: 'Teal' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'TV and streaming' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.clear(name);
    await user.type(name, 'Films');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Films', hue: 'teal', icon: 'tv' });
  });

  it('stays open and explains a conflict', async () => {
    const onClose = vi.fn();
    const { user } = renderWithProviders(
      <RenameVaultDialog
        vault={vault}
        onClose={onClose}
        onSubmit={() => Promise.resolve('conflict')}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Someone else changed this vault. Check it and try again.'),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('DeleteVaultDialog', () => {
  it('deletes only once the vault name is typed (any case)', async () => {
    const onConfirm = vi.fn<() => Promise<VaultActionResult>>().mockResolvedValue('done');
    const { user } = renderWithProviders(
      <DeleteVaultDialog name="Streaming" itemCount={4} onClose={vi.fn()} onConfirm={onConfirm} />,
    );

    expect(
      screen.getByText(
        "This deletes the vault and its 4 items, for everyone in it. It can't be undone.",
      ),
    ).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Delete vault' });
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText('Type “Streaming” to confirm'), 'Stream');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText('Type “Streaming” to confirm'), 'ING');
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledOnce());
  });

  it('asks for the word "delete" for an unnamed vault and shows a failure', async () => {
    const { user } = renderWithProviders(
      <DeleteVaultDialog onClose={vi.fn()} onConfirm={() => Promise.resolve('forbidden')} />,
    );

    await user.type(screen.getByLabelText('Type “delete” to confirm'), 'delete{Enter}');

    expect(
      await screen.findByText('Only a manager of this vault can do this.'),
    ).toBeInTheDocument();
  });
});

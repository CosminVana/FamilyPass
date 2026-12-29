import { expect, type Page, test } from '@playwright/test';

import { acceptVaultKey, compareFingerprints, escapeRegExp, relock, signUp } from '../support/app.ts';
import { rememberSecret, unique } from '../support/runState.ts';

test('two users share a vault, then the owner removes the other', async ({ browser }) => {
  const vaultName = rememberSecret(unique('E2E shared vault'));
  const title = rememberSecret(unique('E2E shared item'));
  const password = rememberSecret(unique('Shared-password'));

  const a = await signUp(browser, 'ana');
  const b = await signUp(browser, 'bob');

  await relock(a.page, a.account, '/vaults/new');
  await a.page.getByLabel('Vault name').fill(vaultName);
  await a.page.getByRole('button', { name: 'Create vault' }).click();
  await expect(a.page.getByRole('heading', { level: 1, name: vaultName })).toBeVisible();
  const vaultId = new URL(a.page.url()).pathname.split('/')[2];

  await a.page.getByRole('link', { name: 'New item' }).click();
  await expect(a.page.getByRole('combobox', { name: /^Vault/ })).toContainText(vaultName);
  await a.page.getByLabel('Title').fill(title);
  await a.page.getByLabel('Password', { exact: true }).fill(password);
  await a.page.getByRole('button', { name: 'Save item' }).click();
  await expect(a.page.getByRole('heading', { level: 2, name: title })).toBeVisible();

  await relock(a.page, a.account, `/vaults/${vaultId}/invite`);
  await a.page.getByLabel('Email').fill(b.account.email);
  await a.page.getByRole('button', { name: 'Find' }).click();
  await a.page.getByRole('radio', { name: /^Can edit/ }).check();
  await expect(a.page.getByRole('button', { name: 'Send invitation' })).toBeDisabled();
  await compareFingerprints(a.page);
  await a.page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(a.page.getByText('Invitation sent. They get the key once they accept.')).toBeVisible();

  await relock(b.page, b.account, '/vaults');
  const invitation = b.page.getByRole('listitem').filter({ hasText: 'invited you to a shared vault' });
  await invitation.getByRole('button', { name: 'Accept' }).click();
  await expect(b.page.getByText('Waiting for key')).toBeVisible();

  await relock(a.page, a.account, `/vaults/${vaultId}`);
  const bobRow = memberRow(a.page, b.account.email);
  await expect(bobRow).toBeVisible();
  await expect(bobRow).not.toContainText('Waiting for key', { timeout: 60_000 });

  await relock(b.page, b.account, `/vaults/${vaultId}`);
  await acceptVaultKey(b.page, a.account);
  await expect(b.page.getByRole('heading', { level: 1, name: vaultName })).toBeVisible({ timeout: 60_000 });

  await relock(b.page, b.account, `/vaults/${vaultId}`);
  await expect(b.page.getByRole('heading', { level: 1, name: vaultName })).toBeVisible({ timeout: 60_000 });
  await b.page.getByRole('link', { name: new RegExp(escapeRegExp(title)) }).first().click();
  await b.page.getByRole('button', { name: 'Show Password' }).click();
  await expect(b.page.getByText(password, { exact: true })).toBeVisible();

  await relock(a.page, a.account, `/vaults/${vaultId}`);
  await memberRow(a.page, b.account.email).getByRole('button', { name: 'Remove' }).click();
  await a.page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(a.page).toHaveURL(new RegExp(`/vaults/${vaultId}/removed/`), { timeout: 120_000 });
  await expect(a.page.getByRole('heading', { level: 1, name: 'After removing someone' })).toBeVisible();
  await expect(a.page.getByText('no longer has access, and the vault has a new key.')).toBeVisible();
  await expect(a.page.getByRole('list', { name: 'Items they could see' })).toContainText(title);

  await relock(b.page, b.account, '/vaults');
  await expect(b.page.getByText(vaultName)).toHaveCount(0);

  await closeAll(a, b);
});



const memberRow = (page: Page, email: string) =>
  page.getByRole('list', { name: 'People' }).getByRole('listitem').filter({ hasText: email });

async function closeAll(...users: { page: Page }[]) {
  for (const user of users) await user.page.context().close();
}


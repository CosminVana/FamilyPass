import { expect, test } from '@playwright/test';

import { lockButton, signUp, unlock } from '../support/app.ts';
import { rememberSecret, unique } from '../support/runState.ts';

test('a new user registers and keeps an item', async ({ browser }) => {
  const { page, account } = await signUp(browser, 'cleo');
  const title = rememberSecret(unique('E2E title'));
  const username = 'cleo@example.org';
  const password = rememberSecret(unique('Item-password'));
  const notes = rememberSecret(unique('E2E note'));
  const newPassword = rememberSecret(unique('Edited-password'));

  await page.getByRole('link', { name: 'New item' }).first().click();
  await expect(page).toHaveURL(/\/items\/new/);
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('textbox', { name: 'Username or email' }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('textbox', { name: 'Website' }).fill('https://example.org/login');
  await page.getByRole('textbox', { name: 'Notes' }).fill(notes);
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(page).toHaveURL(/\/items\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();

  const search = page.getByRole('searchbox', { name: 'Search items' });
  await search.fill(title.slice(-12));
  await expect(page.getByRole('list', { name: 'Items' }).getByRole('link', { name: new RegExp(`^${title}`) })).toBeVisible();
  await search.fill('no-such-item-anywhere');
  await expect(page.getByText('No items match')).toBeVisible();
  await search.fill('');

  await page.getByRole('list', { name: 'Items' }).getByRole('link', { name: new RegExp(`^${title}`) }).click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.getByLabel('Password', { exact: true }).fill(newPassword);
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(page).toHaveURL(/\/items\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();

  await lockButton(page).click();
  await expect(page).toHaveURL(/\/unlock/);
  await unlock(page, account);
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Show Password' }).click();
  await expect(page.getByText(newPassword, { exact: true })).toBeVisible();
  await expect(page.getByText(notes)).toBeVisible();

  await page.context().close();
});

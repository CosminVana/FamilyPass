import { type Browser, expect, type Page } from '@playwright/test';

import { findLink, waitForEmail } from './email.ts';
import { EMAIL_DIR } from './runEnv.ts';
import { type Account, newAccount, rememberAccount } from './runState.ts';

export async function signUp(browser: Browser, name: string): Promise<{ page: Page; account: Account }> {
  const account = newAccount(name);
  rememberAccount(account);
  const context = await browser.newContext();
  const page = await context.newPage();

  await register(page, account);
  await confirmEmail(page, account);
  await signIn(page, account);
  await unlock(page, account);
  await expect(page).toHaveURL(/\/items/);
  return { page, account };
}

export async function register(page: Page, account: Account) {
  await page.goto('/register');
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Login password/).fill(account.loginPassword);
  await page.getByLabel(/^Confirm login password/).fill(account.loginPassword);
  await page.getByRole('checkbox', { name: /I agree to the Terms of use/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/\/register\/master-password/);
  await page.getByLabel(/^Master password\s\*$/).fill(account.masterPassword);
  await page.getByLabel(/^Confirm master password/).fill(account.masterPassword);
  await page.getByRole('checkbox', { name: /forgotten master password cannot be recovered/ }).check();
  const create = page.getByRole('button', { name: 'Create account' });
  await expect(create).toBeEnabled({ timeout: 60_000 });
  await create.click();
  await expect(page).toHaveURL(/\/register\/confirm-email/, { timeout: 120_000 });
}

export async function confirmEmail(page: Page, account: Account) {
  const email = await waitForEmail(EMAIL_DIR, account.email, 'Confirm your email address');
  const link = findLink(email.text, '/confirm-email');
  expect(link, 'confirmation link in the email').toBeTruthy();
  await page.goto(link!);
  await page.getByLabel(/^Login password/).fill(account.loginPassword);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Email confirmed' })).toBeVisible();
}

export async function signIn(page: Page, account: Account) {
  if (!/\/login/.test(page.url())) await page.goto('/login');
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Login password/).fill(account.loginPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/unlock/, { timeout: 60_000 });
}

export async function unlock(page: Page, account: Account, masterPassword = account.masterPassword) {
  await expect(page).toHaveURL(/\/unlock/);
  await page.getByLabel('Master password', { exact: true }).fill(masterPassword);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page).not.toHaveURL(/\/unlock/, { timeout: 120_000 });
}

export const lockButton = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Lock now' });

export async function relock(page: Page, account: Account, path: string) {
  await page.goto(path);
  await unlock(page, account);
  await expect(page).toHaveURL(new RegExp(escapeRegExp(path.split('?')[0])));
}

export async function compareFingerprints(page: Page) {
  await page.getByRole('button', { name: 'Compare fingerprints' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Mark as verified' }).click();
  await expect(dialog.getByText('Fingerprint verified')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
}

export async function acceptVaultKey(page: Page, from: Account) {
  await expect(page.getByText(`${from.email} wants to give you access to a vault.`)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
}

export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

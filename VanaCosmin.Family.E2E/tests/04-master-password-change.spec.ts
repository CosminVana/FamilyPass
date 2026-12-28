import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

import { signIn, signUp, unlock } from '../support/app.ts';
import { rememberAccount } from '../support/runState.ts';

test('a changed master password unlocks on another device', async ({ browser }) => {
  const { page, account } = await signUp(browser, 'hal');
  const newMasterPassword = `Master ${randomBytes(4).toString('hex')} velvet harbor quartz lantern`;
  rememberAccount({ ...account, masterPassword: newMasterPassword });

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: /Change master password/ }).click();
  await page.getByLabel(/^Current master password/).fill(account.masterPassword);
  await page.getByLabel(/^New master password/).fill(newMasterPassword);
  await page.getByLabel(/^Confirm new master password/).fill(newMasterPassword);
  await page.getByRole('checkbox', { name: /forgotten master password cannot be recovered/ }).check();
  const change = page.getByRole('button', { name: 'Change master password' });
  await expect(change).toBeEnabled({ timeout: 60_000 });
  await change.click();

  const stepUp = page.getByRole('dialog', { name: "Confirm it's you" });
  await expect(stepUp).toBeVisible({ timeout: 60_000 });
  await stepUp.getByLabel(/^Login password/).fill(account.loginPassword);
  await stepUp.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Your master password was changed.')).toBeVisible({ timeout: 120_000 });

  const second = await (await browser.newContext()).newPage();
  await signIn(second, account);
  await second.getByLabel('Master password', { exact: true }).fill(account.masterPassword);
  await second.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(second.getByText('That master password is incorrect.')).toBeVisible({ timeout: 120_000 });
  await unlock(second, account, newMasterPassword);
  await expect(second).toHaveURL(/\/items/);

  await page.context().close();
  await second.context().close();
});

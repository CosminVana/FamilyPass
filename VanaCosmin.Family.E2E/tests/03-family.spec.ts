import { expect, test } from '@playwright/test';

import { acceptVaultKey, compareFingerprints, confirmEmail, register, relock, signUp, unlock } from '../support/app.ts';
import { findLink, waitForEmail } from '../support/email.ts';
import { EMAIL_DIR } from '../support/runEnv.ts';
import { newAccount, rememberAccount, unique } from '../support/runState.ts';

test('a family invites a new person, shares its vault, then removes them', async ({ browser }) => {
  const familyName = unique('E2E family');
  const a = await signUp(browser, 'fay');

  await relock(a.page, a.account, '/families/new');
  await a.page.getByLabel(/^Family name/).fill(familyName);
  await a.page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(a.page.getByRole('heading', { level: 1, name: familyName })).toBeVisible({ timeout: 60_000 });
  const familyId = new URL(a.page.url()).pathname.split('/')[2];

  const b = { account: newAccount('gus'), page: await (await browser.newContext()).newPage() };
  rememberAccount(b.account);
  await a.page.getByRole('link', { name: 'Invite people' }).click();
  await a.page.getByLabel(/^Email address/).fill(b.account.email);
  await a.page.getByRole('checkbox', { name: 'Family', exact: true }).check();
  await a.page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(a.page.getByText('Invitation sent')).toBeVisible();

  const invitation = await waitForEmail(EMAIL_DIR, b.account.email, 'invited you to the family');
  const invitationLink = findLink(invitation.text, '/families/invitations/');
  expect(invitationLink, 'invitation link in the email').toBeTruthy();

  await register(b.page, b.account);
  await confirmEmail(b.page, b.account);
  await b.page.goto(invitationLink!);
  await b.page.getByRole('link', { name: 'Sign in' }).click();
  await b.page.getByLabel(/^Email/).fill(b.account.email);
  await b.page.getByLabel(/^Login password/).fill(b.account.loginPassword);
  await b.page.getByRole('button', { name: 'Sign in' }).click();
  await b.page.getByRole('link', { name: 'Unlock' }).click();
  await unlock(b.page, b.account);
  await b.page.getByRole('button', { name: 'Join' }).click();
  await expect(b.page).toHaveURL(new RegExp(`/families/${familyId}`));
  await expect(b.page.getByText('You joined the family')).toBeVisible();

  await relock(a.page, a.account, `/families/${familyId}`);
  await a.page.getByRole('link', { name: 'Review' }).click();
  await expect(a.page.getByText(`${b.account.email} joined your family.`)).toBeVisible();
  await expect(a.page.getByText('Family: Can view')).toBeVisible();
  await expect(a.page.getByRole('button', { name: 'Give access' })).toHaveCount(0);
  await compareFingerprints(a.page);
  await a.page.getByRole('button', { name: 'Give access' }).click();
  await expect(a.page.getByRole('button', { name: 'Give access' })).toHaveCount(0);
  await expect(async () => {
    await relock(b.page, b.account, '/vaults');
    await expect(b.page.getByRole('button', { name: 'Accept' })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 120_000 });
  await b.page.getByRole('button', { name: 'Accept' }).click();
  await expect(b.page.getByText('Waiting for key')).toBeVisible();

  await relock(a.page, a.account, '/vaults');
  const approval = b.page.getByRole('link', { name: /Waiting for your approval/ });
  await expect(async () => {
    await relock(b.page, b.account, '/vaults');
    await expect(approval).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 120_000 });
  await approval.click();
  await acceptVaultKey(b.page, a.account);
  const drawer = b.page.getByRole('navigation', { name: 'Main' });
  await expect(async () => {
    await relock(b.page, b.account, '/vaults');
    await expect(drawer.getByRole('link', { name: 'Family', exact: true })).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 120_000 });

  await relock(a.page, a.account, `/families/${familyId}/members`);
  await a.page.getByRole('button', { name: `Actions for ${b.account.email}` }).click();
  await a.page.getByRole('menuitem', { name: 'Remove from family' }).click();
  await a.page.getByRole('dialog').getByRole('button', { name: 'Remove from family' }).click();
  await expect(a.page.getByText('Removed from the family')).toBeVisible({ timeout: 120_000 });
  await expect(a.page.getByText('These vaults got new keys')).toBeVisible();

  await relock(b.page, b.account, '/families');
  await expect(b.page.getByText(familyName)).toHaveCount(0);
  await expect(drawer.getByRole('link', { name: 'Family', exact: true })).toHaveCount(0);

  await a.page.context().close();
  await b.page.context().close();
});

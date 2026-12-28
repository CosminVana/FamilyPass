import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';

import { API_URL } from '../support/runEnv.ts';
import { rememberedAccounts } from '../support/runState.ts';

test('a change without the auth key is refused', async ({ playwright }) => {
  const [account] = rememberedAccounts();
  test.skip(!account, 'Needs the account scenario 1 registers.');

  const api = await playwright.request.newContext({ baseURL: API_URL, ignoreHTTPSErrors: true });
  try {
    const login = await api.post('/auth/login', {
      data: { email: account.email, password: account.loginPassword, deviceName: 'E2E API check' },
    });
    expect(login.status()).toBe(200);
    const { accessToken } = (await login.json()) as { accessToken: string };
    const authorization = { Authorization: `Bearer ${accessToken}` };

    const read = await api.get('/account', { headers: authorization });
    expect(read.status(), 'reading needs no auth key').toBe(200);

    const withoutKey = await api.put('/account', { headers: authorization, data: { name: 'No auth key' } });
    expect(withoutKey.status()).toBe(403);
    expect(Object.keys(((await withoutKey.json()) as { errors: Record<string, string[]> }).errors)).toContain('AuthKey');

    const wrongKey = await api.put('/account', {
      headers: { ...authorization, 'X-Auth-Key': randomBytes(32).toString('base64') },
      data: { name: 'Wrong auth key' },
    });
    expect(wrongKey.status()).toBe(403);

    const after = (await (await api.get('/account', { headers: authorization })).json()) as { name: string | null };
    expect(after.name).not.toBe('No auth key');
    expect(after.name).not.toBe('Wrong auth key');
  } finally {
    await api.dispose();
  }
});

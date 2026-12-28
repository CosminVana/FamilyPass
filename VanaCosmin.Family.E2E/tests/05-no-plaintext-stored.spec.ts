import { expect, test } from '@playwright/test';

import { API_LOG, CONNECTION_STRING, RUN_DIR } from '../support/runEnv.ts';
import { rememberedSecrets } from '../support/runState.ts';
import { findInText, readIfExists, scanDatabase } from '../support/secretScan.ts';

test('no plaintext secret is stored or logged', async () => {
  const secrets = rememberedSecrets();
  test.skip(secrets.length === 0, 'Run scenarios 1–4 first: they record what they typed.');
  expect(secrets.length).toBeGreaterThan(5);

  const describe = (index: number) => `secret #${index} (${secrets[index].slice(0, 4)}…)`;

  const hits = scanDatabase(CONNECTION_STRING, secrets, RUN_DIR);
  expect(
    hits.map((hit) => `${hit.table}.${hit.column}: ${describe(hit.needle)} in ${hit.rows} row(s)`),
    'plaintext found in the database',
  ).toEqual([]);

  const log = readIfExists(API_LOG);
  expect(log.length, 'the API log was captured').toBeGreaterThan(0);
  expect(findInText(log, secrets).map(describe), 'plaintext found in the API log').toEqual([]);
});

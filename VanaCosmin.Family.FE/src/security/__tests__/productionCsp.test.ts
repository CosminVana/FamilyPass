import { beforeAll, describe, expect, it } from 'vitest';

import { deriveMasterKey, initSodium, toHex } from '~/crypto';
import {
  type CspHarnessReport,
  HARNESS_KDF_PARAMS,
  HARNESS_PASSWORD,
  HARNESS_SALT,
} from '~/test/cspHarness/types';

const runHarness = () =>
  new Promise<CspHarnessReport>((resolve, reject) => {
    const iframe = document.createElement('iframe');
    const timeout = setTimeout(() => reject(new Error('The CSP harness did not report.')), 30_000);
    const onMessage = (event: MessageEvent<CspHarnessReport>) => {
      if (event.source !== iframe.contentWindow || event.data?.type !== 'csp-harness') return;
      clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      iframe.remove();
      resolve(event.data);
    };
    window.addEventListener('message', onMessage);
    iframe.src = '/__csp-harness.html';
    document.body.appendChild(iframe);
  });

beforeAll(async () => {
  await initSodium();
});

describe('production CSP', { timeout: 45_000 }, () => {
  it('lets libsodium (WASM) and the Argon2id worker run, through the Trusted Types worker policy', async () => {
    const report = await runHarness();
    const expected = toHex(
      await deriveMasterKey(HARNESS_PASSWORD, HARNESS_SALT, HARNESS_KDF_PARAMS),
    );

    expect(report.error).toBeUndefined();
    expect(report.violations).toEqual([]);
    expect(report.keyHex).toBe(expected);
    expect(report.controls.workerWasmCompiles).toBe(true);
  });

  it('is really enforced on the page and in workers (controls)', async () => {
    const { controls } = await runHarness();

    expect(controls).toEqual({
      trustedTypesBlocksHtml: true,
      trustedTypesBlocksRawWorkerUrl: true,
      evalBlocked: true,
      workerEvalBlocked: true,
      workerWasmCompiles: true,
    });
  });
});

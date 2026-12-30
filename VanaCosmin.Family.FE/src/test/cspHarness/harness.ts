import { deriveMasterKey, initSodium, toHex } from '~/crypto';
import { trustedWorkerUrl } from '~/security/trustedTypes';

import {
  type CspHarnessReport,
  HARNESS_KDF_PARAMS,
  HARNESS_PASSWORD,
  HARNESS_SALT,
  type WasmProbeResult,
} from './types';
import probeUrl from './wasmProbe.worker.ts?worker&url';

const violations: string[] = [];
document.addEventListener('securitypolicyviolation', (event) => {
  violations.push(`${event.violatedDirective}: ${event.blockedURI}`);
});

const throws = (action: () => unknown) => {
  try {
    action();
    return false;
  } catch {
    return true;
  }
};

const probeWorker = () =>
  new Promise<WasmProbeResult>((resolve, reject) => {
    const worker = new Worker(trustedWorkerUrl(probeUrl), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WasmProbeResult>) => {
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = () => reject(new Error('The probe worker failed to start.'));
    worker.postMessage('probe');
  });

const report = (data: Omit<CspHarnessReport, 'type'>) =>
  window.parent.postMessage({ type: 'csp-harness', ...data }, window.location.origin);

const run = async () => {
  let keyHex: string | undefined;
  let error: string | undefined;
  try {
    await initSodium();
    keyHex = toHex(await deriveMasterKey(HARNESS_PASSWORD, HARNESS_SALT, HARNESS_KDF_PARAMS));
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  const cryptoViolations = [...violations];

  const probe = await probeWorker().catch(() => ({ wasmCompiles: false, evalBlocked: false }));
  report({
    error,
    keyHex,
    violations: cryptoViolations,
    controls: {
      trustedTypesBlocksHtml: throws(() => {
        document.body.innerHTML = '<b>raw html</b>';
      }),
      trustedTypesBlocksRawWorkerUrl: throws(() => new Worker(probeUrl, { type: 'module' })),
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      evalBlocked: throws(() => new Function('return 1')),
      workerEvalBlocked: probe.evalBlocked,
      workerWasmCompiles: probe.wasmCompiles,
    },
  });
};

void run();

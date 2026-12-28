export type CspHarnessReport = {
  type: 'csp-harness';
  error?: string;
  keyHex?: string;
  violations: string[];
  controls: {
    trustedTypesBlocksHtml: boolean;
    trustedTypesBlocksRawWorkerUrl: boolean;
    evalBlocked: boolean;
    workerEvalBlocked: boolean;
    workerWasmCompiles: boolean;
  };
};

export type WasmProbeResult = { wasmCompiles: boolean; evalBlocked: boolean };

export const HARNESS_SALT = Uint8Array.from({ length: 16 }, (_, i) => i);
export const HARNESS_PASSWORD = 'correct horse battery staple';
export const HARNESS_KDF_PARAMS = { memoryMiB: 19, iterations: 2 };

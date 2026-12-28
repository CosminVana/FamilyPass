/// <reference lib="webworker" />
import type { WasmProbeResult } from './types';

const EMPTY_WASM_MODULE = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

self.onmessage = async () => {
  let wasmCompiles = false;
  try {
    await WebAssembly.compile(EMPTY_WASM_MODULE);
    wasmCompiles = true;
  } catch {
    wasmCompiles = false;
  }

  let evalBlocked = false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function('return 1');
  } catch {
    evalBlocked = true;
  }

  const result: WasmProbeResult = { wasmCompiles, evalBlocked };
  self.postMessage(result);
};

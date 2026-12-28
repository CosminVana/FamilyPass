import { describe, expect, it } from 'vitest';

describe('Web Worker support', () => {
  it('loads a module worker and exchanges messages', async () => {
    const worker = new Worker(new URL('../workers/echo.worker.ts', import.meta.url), {
      type: 'module',
    });

    const result = await new Promise<number>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<number>) => resolve(event.data);
      worker.onerror = (event) => reject(new Error(event.message));
      worker.postMessage(21);
    });

    worker.terminate();
    expect(result).toBe(42);
  });
});

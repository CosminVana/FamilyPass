import sodium from 'libsodium-wrappers-sumo';

type Sodium = typeof sodium;

let initialized = false;
let initPromise: Promise<Sodium> | undefined;

export function initSodium(): Promise<Sodium> {
  initPromise ??= sodium.ready.then(() => {
    initialized = true;
    return sodium;
  });
  return initPromise;
}

export function getSodium(): Sodium {
  if (!initialized) {
    throw new Error('libsodium is not initialized: await initSodium() first.');
  }
  return sodium;
}

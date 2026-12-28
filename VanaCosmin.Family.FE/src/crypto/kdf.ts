import { trustedWorkerUrl } from '~/security/trustedTypes';

import { utf8Encode } from './codec';
import { KDF_OUTPUT_LENGTH, KDF_RANGE, KDF_SALT_LENGTH, MIB } from './constants';
import { CryptoError } from './errors';
import type { KdfRequest, KdfResponse } from './kdf.worker';
import kdfWorkerUrl from './kdf.worker.ts?worker&url';

export interface KdfParams {
  memoryMiB: number;
  iterations: number;
}

export function assertKdfParamsInRange(params: KdfParams): void {
  const { memoryMiB, iterations } = params;
  if (
    !Number.isInteger(memoryMiB) ||
    !Number.isInteger(iterations) ||
    memoryMiB < KDF_RANGE.memoryMiB.min ||
    memoryMiB > KDF_RANGE.memoryMiB.max ||
    iterations < KDF_RANGE.iterations.min ||
    iterations > KDF_RANGE.iterations.max
  ) {
    throw new CryptoError('KDF parameters are outside the allowed range.');
  }
}

export function deriveMasterKey(
  password: string,
  salt: Uint8Array,
  params: KdfParams,
): Promise<Uint8Array> {
  assertKdfParamsInRange(params);
  if (salt.length !== KDF_SALT_LENGTH) throw new CryptoError('Salt must be 16 bytes.');

  return new Promise<Uint8Array>((resolve, reject) => {
    const worker = new Worker(trustedWorkerUrl(kdfWorkerUrl), { type: 'module' });
    const passwordBytes = utf8Encode(password.normalize('NFKC'));
    const finish = () => worker.terminate();

    worker.onmessage = (event: MessageEvent<KdfResponse>) => {
      finish();
      if ('key' in event.data && event.data.key.length === KDF_OUTPUT_LENGTH)
        resolve(event.data.key);
      else reject(new CryptoError('Key derivation failed.'));
    };
    worker.onerror = () => {
      finish();
      reject(new CryptoError('Key derivation failed.'));
    };

    const request: KdfRequest = {
      password: passwordBytes,
      salt,
      opsLimit: params.iterations,
      memLimit: params.memoryMiB * MIB,
    };
    worker.postMessage(request, [passwordBytes.buffer]);
  });
}

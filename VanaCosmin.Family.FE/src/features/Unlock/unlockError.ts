export type UnlockFailure =
  | 'wrongPassword'
  | 'kdfOutOfRange'
  | 'integrity'
  | 'personalVaultMissing';

export class UnlockError extends Error {
  readonly reason: UnlockFailure;

  constructor(reason: UnlockFailure) {
    super(`Unlock failed: ${reason}`);
    this.name = 'UnlockError';
    this.reason = reason;
  }
}

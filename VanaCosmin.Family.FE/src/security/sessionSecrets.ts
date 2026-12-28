let loginPassword: string | undefined;

export const rememberLoginPassword = (password: string): void => {
  loginPassword = password;
};

export const getLoginPassword = (): string | undefined => loginPassword;

export const forgetLoginPassword = (): void => {
  loginPassword = undefined;
};

export interface PendingUnlock {
  commit(): void;
  discard(): void;
  conflictsWith?(loginPassword: string): boolean;
}

let pending: PendingUnlock | undefined;

export const holdPendingUnlock = (unlock: PendingUnlock): void => {
  pending?.discard();
  pending = unlock;
};

export const hasPendingUnlock = (): boolean => pending !== undefined;

export const pendingUnlockConflictsWith = (loginPassword: string): boolean =>
  pending?.conflictsWith?.(loginPassword) ?? false;

export const takePendingUnlock = (): PendingUnlock | undefined => {
  const unlock = pending;
  pending = undefined;
  return unlock;
};

export const discardPendingUnlock = (): void => {
  pending?.discard();
  pending = undefined;
};

export const wipeSessionSecrets = (): void => {
  forgetLoginPassword();
  discardPendingUnlock();
};

import { forgetLoginPassword, takePendingUnlock } from '~/security/sessionSecrets';

export {
  discardPendingUnlock as cancelUnlock,
  hasPendingUnlock,
  pendingUnlockConflictsWith,
} from '~/security/sessionSecrets';

export const continueUnlock = (): boolean => {
  const pending = takePendingUnlock();
  if (!pending) return false;
  forgetLoginPassword();
  pending.commit();
  return true;
};

import { isLongEnough } from '~/security/masterPasswordPolicy';
import { isPasswordReuse } from '~/security/passwordReuse';
import { MIN_MASTER_PASSWORD_SCORE } from '~/security/passwordStrength';

export interface MasterPasswordChecks {
  longEnough: boolean;
  strongEnough: boolean;
  differsFromCurrent: boolean;
  differsFromLogin: boolean;
  matches: boolean;
}

export interface MasterPasswordInput {
  current: string;
  next: string;
  confirm: string;
  loginPassword?: string;
  score?: number;
}

export function masterPasswordChecks({
  current,
  next,
  confirm,
  loginPassword,
  score,
}: MasterPasswordInput): MasterPasswordChecks {
  return {
    longEnough: isLongEnough(next),
    strongEnough: !!next && score !== undefined && score >= MIN_MASTER_PASSWORD_SCORE,
    differsFromCurrent: !!next && next.normalize('NFKC') !== current.normalize('NFKC'),
    differsFromLogin: !!next && !(loginPassword && isPasswordReuse(next, loginPassword)),
    matches: !!next && next === confirm,
  };
}

export const canChangeMasterPassword = (
  input: MasterPasswordInput,
  acknowledged: boolean,
): boolean =>
  !!input.current && acknowledged && Object.values(masterPasswordChecks(input)).every(Boolean);

export type ChangeMasterPasswordResult =
  | { status: 'changed' }
  | { status: 'wrongCurrent' }
  | { status: 'cancelled' }
  | { status: 'conflict' }
  | { status: 'failed' };

export function changeFailure(error: unknown): ChangeMasterPasswordResult {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
  return status === 409 ? { status: 'conflict' } : { status: 'failed' };
}

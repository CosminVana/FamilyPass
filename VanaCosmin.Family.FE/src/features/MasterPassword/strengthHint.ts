import { MIN_MASTER_PASSWORD_SCORE, type WeaknessReason } from '~/security/passwordStrength';

const REASON_TEXT: Record<WeaknessReason, string> = {
  personal: 'weakReasonPersonal',
  common: 'weakReasonCommon',
  name: 'weakReasonName',
  date: 'weakReasonDate',
  keyboard: 'weakReasonKeyboard',
  sequence: 'weakReasonSequence',
  repeat: 'weakReasonRepeat',
};

const MAX_REASONS = 2;

interface Strength {
  score?: number;
  crackTime?: string;
  reasons?: WeaknessReason[];
  failed: boolean;
}

export function strengthHint(
  t: (key: string, options?: Record<string, unknown>) => string,
  password: string,
  { score, crackTime, reasons = [], failed }: Strength,
): string | undefined {
  if (!password) return undefined;
  if (failed) return t('strengthUnavailable');
  if (score === undefined) return undefined;
  if (score >= MIN_MASTER_PASSWORD_SCORE) return t('strengthCrackTime', { time: crackTime });
  return [
    t('passwordTooEasyToGuess'),
    ...reasons.slice(0, MAX_REASONS).map((reason) => t(REASON_TEXT[reason])),
    t('passwordUseUnrelatedWords'),
  ].join(' ');
}

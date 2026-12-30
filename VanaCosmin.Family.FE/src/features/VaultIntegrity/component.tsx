import { Alert, type AlertColor, AlertTitle } from '@mui/material';
import { useTranslation } from 'react-i18next';

import type { VaultProblem } from '~/hooks/useVaultSummaries';

const PROBLEM: Record<VaultProblem, { text: string; title?: string; severity?: AlertColor }> = {
  noKey: { text: 'vaultProblemNoKey' },
  checkingKey: {
    text: 'vaultProblemCheckingKey',
    title: 'vaultProblemCheckingKeyTitle',
    severity: 'info',
  },
  keyCheckFailed: {
    text: 'vaultProblemKeyCheckFailed',
    title: 'vaultProblemKeyCheckFailedTitle',
    severity: 'warning',
  },
  needsApproval: {
    text: 'vaultProblemNeedsApproval',
    title: 'vaultProblemNeedsApprovalTitle',
    severity: 'info',
  },
  granterChanged: { text: 'vaultProblemGranterChanged' },
  keyRefused: { text: 'vaultProblemKeyRefused' },
  unreadable: { text: 'vaultProblemUnreadable' },
  mismatch: { text: 'vaultProblemMismatch' },
  rollback: { text: 'vaultProblemRollback' },
  otherKey: { text: 'vaultProblemOtherKey' },
  rosterRefused: { text: 'vaultProblemRosterRefused' },
  accessDiffers: { text: 'vaultProblemAccessDiffers' },
};

export const VaultProblemAlert = ({ problem }: { problem: VaultProblem }) => {
  const { t } = useTranslation();
  const { text, title = 'vaultProblemTitle', severity = 'error' } = PROBLEM[problem];

  return (
    <Alert severity={severity} data-problem={problem}>
      <AlertTitle>{t(title)}</AlertTitle>
      {t(text)}
    </Alert>
  );
};

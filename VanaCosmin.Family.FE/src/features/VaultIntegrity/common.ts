import type { VaultProblem } from '~/hooks/useVaultSummaries';

export const VAULT_PROBLEM_SHORT: Record<VaultProblem, string> = {
  noKey: 'vaultProblemNoKeyShort',
  checkingKey: 'vaultProblemCheckingKeyShort',
  keyCheckFailed: 'vaultProblemKeyCheckFailedShort',
  needsApproval: 'vaultProblemNeedsApprovalShort',
  granterChanged: 'vaultProblemGranterChangedShort',
  keyRefused: 'vaultProblemKeyRefusedShort',
  unreadable: 'vaultProblemUnreadableShort',
  mismatch: 'vaultProblemMismatchShort',
  rollback: 'vaultProblemRollbackShort',
  otherKey: 'vaultProblemOtherKeyShort',
  rosterRefused: 'vaultProblemRosterRefusedShort',
  accessDiffers: 'vaultProblemAccessDiffersShort',
};

export const isPendingProblem = (problem: VaultProblem): boolean =>
  problem === 'checkingKey' || problem === 'keyCheckFailed' || problem === 'needsApproval';

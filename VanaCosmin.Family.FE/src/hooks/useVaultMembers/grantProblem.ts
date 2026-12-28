import { normalizeGuid } from '~/crypto';
import type { VaultProblem } from '~/hooks/useVaultSummaries';
import type { VaultResponse } from '~/store';

import type { GrantOutcomes } from './grantOutcomes';

export function grantProblem(vault: VaultResponse, outcomes: GrantOutcomes): VaultProblem {
  const outcome = outcomes.get(normalizeGuid(vault.id));
  if (outcome?.sealed !== vault.membership.encryptedVaultKey) return 'checkingKey';
  const { result } = outcome;
  switch (result.status) {
    case 'needsApproval':
      return 'needsApproval';
    case 'failed':
      return 'keyCheckFailed';
    case 'refused':
      if (result.reason === 'granterKeysChanged') return 'granterChanged';
      return result.reason === 'rollback' ? 'rollback' : 'keyRefused';
    default:
      return 'noKey';
  }
}

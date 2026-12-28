import type { VaultSummary } from '~/hooks/useVaultSummaries';

export type ShareMode = 'move' | 'copy';

export const shareModeFor = (source: Pick<VaultSummary, 'permission'> | undefined): ShareMode =>
  source?.permission === 'Manage' ? 'move' : 'copy';

const TYPE_ORDER: Record<VaultSummary['type'], number> = { Personal: 0, Shared: 1, Family: 2 };

export function shareTargets(
  vaults: readonly VaultSummary[],
  sourceVaultId: string,
): VaultSummary[] {
  return vaults
    .filter(
      (vault) =>
        vault.id.toLowerCase() !== sourceVaultId.toLowerCase() &&
        vault.permission !== 'View' &&
        !vault.problem,
    )
    .toSorted(
      (a, b) =>
        TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || (a.name ?? '').localeCompare(b.name ?? ''),
    );
}

import type { VaultDetails } from '~/hooks/useVaultActions';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { FamilyResponse } from '~/store';

export const MAX_FAMILY_NAME_LENGTH = 100;

export const DEFAULT_FAMILY_VAULT: VaultDetails = { name: 'Family', hue: 'green', icon: 'home' };

export type FamilyNameProblem = 'required' | 'tooLong';

export function familyNameProblem(name: string): FamilyNameProblem | undefined {
  const trimmed = name.trim();
  if (!trimmed) return 'required';
  if (trimmed.length > MAX_FAMILY_NAME_LENGTH) return 'tooLong';
  return undefined;
}

const sameId = (a: string | null | undefined, b: string) =>
  !!a && a.toLowerCase() === b.toLowerCase();

export const vaultsOfFamily = (vaults: readonly VaultSummary[], familyId: string) =>
  vaults.filter((vault) => vault.type === 'Family' && sameId(vault.ownerFamilyId, familyId));

export interface FamilyCard {
  family: FamilyResponse;
  vaultCount: number;
  itemCount?: number;
}

export function familyCards(
  families: readonly FamilyResponse[],
  vaults: readonly VaultSummary[],
  itemCounts?: ReadonlyMap<string, number>,
): FamilyCard[] {
  return families.map((family) => {
    const own = vaultsOfFamily(vaults, family.id);
    const itemCount = itemCounts
      ? own.reduce((sum, vault) => sum + (itemCounts.get(vault.id) ?? 0), 0)
      : undefined;
    return { family, vaultCount: own.length, itemCount };
  });
}

export interface FamilyVaultGroup {
  familyId: string | null;
  name?: string;
  vaults: VaultSummary[];
}

export function groupFamilyVaults(
  vaults: readonly VaultSummary[],
  families: readonly FamilyResponse[],
): FamilyVaultGroup[] {
  const groups: FamilyVaultGroup[] = families
    .map((family) => ({
      familyId: family.id,
      name: family.name,
      vaults: vaultsOfFamily(vaults, family.id),
    }))
    .filter((group) => group.vaults.length > 0);
  const rest = vaults.filter(
    (vault) =>
      vault.type === 'Family' && !families.some((family) => sameId(vault.ownerFamilyId, family.id)),
  );
  if (rest.length > 0) groups.push({ familyId: null, vaults: rest });
  return groups;
}

import { keyRing, type KnownVault, normalizeGuid } from '~/crypto';
import { contactsStore, type KnownVaults, updateContactsData } from '~/hooks/useContacts';
import { type RosterMember, summarizeVault } from '~/hooks/useVaultSummaries';
import type { ThunkResult, VaultResponse } from '~/store';

export const MAX_KNOWN_VAULTS_BYTES = 128 * 1024;

export const managersOf = (roster: readonly RosterMember[]): Record<string, string> =>
  Object.fromEntries(
    roster
      .filter((member) => member.permission === 'manage')
      .map((member) => [normalizeGuid(member.userId), member.fingerprint]),
  );

export function mergeKnownVaults(
  stored: KnownVaults,
  checked: ReadonlyMap<string, KnownVault>,
  maxBytes = MAX_KNOWN_VAULTS_BYTES,
): Map<string, KnownVault> | undefined {
  const merged = new Map(stored);
  let changed = false;
  for (const [id, vault] of checked) {
    const known = merged.get(id);
    if (known) {
      if (vault.keyVersion < known.keyVersion || vault.rosterVersion < known.rosterVersion)
        continue;
      if (vault.keyVersion === known.keyVersion) {
        if (vault.keyHash !== known.keyHash) continue;
        if (vault.rosterVersion === known.rosterVersion) continue;
      }
    }
    merged.delete(id);
    merged.set(id, vault);
    changed = true;
  }
  if (!changed) return undefined;

  let size = JSON.stringify([...merged]).length;
  for (const [id, vault] of merged) {
    if (size <= maxBytes) break;
    if (checked.has(id)) continue;
    size -= JSON.stringify([id, vault]).length + 1;
    merged.delete(id);
  }
  return merged;
}

export const saveKnownVaults =
  (checked: ReadonlyMap<string, KnownVault>): ThunkResult<Promise<void>> =>
  async (dispatch) => {
    const session = contactsStore.session;
    await dispatch(
      updateContactsData((draft) => {
        if (contactsStore.session !== session) return false;
        const merged = mergeKnownVaults(draft.vaults, checked);
        if (!merged) return false;
        draft.vaults = merged;
      }),
    );
  };

export const rememberKnownVaults =
  (vaults: readonly VaultResponse[]): ThunkResult<Promise<void>> =>
  async (dispatch) => {
    const checked = new Map<string, KnownVault>();
    for (const vault of vaults) {
      if (vault.membership.status !== 'Active') continue;
      const { problem, roster, currentKeyVersion, rosterVersion } = summarizeVault(vault);
      if (problem) continue;
      checked.set(normalizeGuid(vault.id), {
        keyVersion: currentKeyVersion,
        rosterVersion,
        keyHash: keyRing.vaultKeyHash(vault.id, currentKeyVersion),
        managers: managersOf(roster),
      });
    }
    if (checked.size > 0) await dispatch(saveKnownVaults(checked));
  };

export const forgetKnownVault = (vaultId: string): ThunkResult<Promise<unknown>> =>
  updateContactsData((draft) => draft.vaults.delete(normalizeGuid(vaultId)));

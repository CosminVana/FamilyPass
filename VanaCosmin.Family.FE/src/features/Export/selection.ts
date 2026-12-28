import type { DecryptedItem } from '~/features/VaultData/itemCrypto';
import type { Folder } from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { MIN_MASTER_PASSWORD_SCORE } from '~/security/passwordStrength';

import type { ExportEntry, ExportFormat } from './formats';

export interface ExportVault {
  id: string;
  name: string | undefined;
  type: VaultSummary['type'];
  itemCount: number;
  shared: boolean;
}

export function exportVaults(vaults: VaultSummary[], items: DecryptedItem[]): ExportVault[] {
  return vaults.map((vault) => ({
    id: vault.id,
    name: vault.name,
    type: vault.type,
    itemCount: items.filter((item) => item.status === 'ok' && item.vaultId === vault.id).length,
    shared: vault.type !== 'Personal',
  }));
}

export const defaultSelection = (vaults: ExportVault[]) =>
  new Set(vaults.filter((vault) => vault.type === 'Personal').map((vault) => vault.id));

export function toExportEntries(
  items: DecryptedItem[],
  vaults: ExportVault[],
  selected: ReadonlySet<string>,
  folders: Folder[],
  unnamedVault: string,
): { entries: ExportEntry[]; skipped: number } {
  const vaultNames = new Map(vaults.map((vault) => [vault.id, vault.name || unnamedVault]));
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));
  let skipped = 0;
  const entries: ExportEntry[] = [];
  for (const item of items) {
    if (!selected.has(item.vaultId)) continue;
    if (item.status !== 'ok') {
      skipped += 1;
      continue;
    }
    const { payload } = item;
    entries.push({
      vault: vaultNames.get(item.vaultId) ?? unnamedVault,
      folder: item.folderId ? (folderNames.get(item.folderId) ?? null) : null,
      type: payload.type,
      title: payload.title,
      username: payload.username,
      password: payload.password,
      urls: [...payload.urls],
      notes: payload.notes,
      customFields: payload.customFields.map((field) => ({ ...field })),
      totpSecret: payload.totpSecret,
      favorite: item.isFavorite,
      updatedAt: item.updatedAt,
    });
  }
  entries.sort((a, b) => a.vault.localeCompare(b.vault) || a.title.localeCompare(b.title));
  return { entries, skipped };
}

export interface ExportChoices {
  format: ExportFormat;
  selected: ReadonlySet<string>;
  plainAcknowledged: boolean;
  filePassword: string;
  confirmPassword: string;
  score?: number;
}

export type ExportProblem =
  | 'nothingSelected'
  | 'plainNotAcknowledged'
  | 'weakFilePassword'
  | 'filePasswordsDiffer';

export function exportProblem(choices: ExportChoices): ExportProblem | undefined {
  if (choices.selected.size === 0) return 'nothingSelected';
  if (choices.format !== 'encryptedJson')
    return choices.plainAcknowledged ? undefined : 'plainNotAcknowledged';
  if (!choices.filePassword || (choices.score ?? 0) < MIN_MASTER_PASSWORD_SCORE)
    return 'weakFilePassword';
  return choices.filePassword === choices.confirmPassword ? undefined : 'filePasswordsDiffer';
}

import { aadFolder, type FolderName, fromBase64, keyRing, toBase64 } from '~/crypto';
import { ensureVaultKey } from '~/hooks/useVaultSummaries';
import type { FolderResponse, VaultResponse } from '~/store';

export const MAX_FOLDER_NAME_LENGTH = 100;

export interface Folder {
  id: string;
  vaultId: string;
  parentFolderId: string | null;
  name?: string;
  source: FolderResponse;
}

export interface FolderNode {
  folder: Folder;
  children: FolderNode[];
}

export interface FolderOption {
  folder: Folder;
  depth: number;
}

export function encryptFolderName(
  vault: VaultResponse,
  folderId: string,
  name: string,
): { encryptedName: string; keyVersion: number } {
  const keyVersion = vault.currentKeyVersion;
  ensureVaultKey(vault, keyVersion);
  const document: FolderName = { name };
  const blob = keyRing.encryptJsonWithVaultKey(
    vault.id,
    keyVersion,
    document,
    aadFolder(vault.id, folderId, keyVersion),
  );
  return { encryptedName: toBase64(blob), keyVersion };
}

export function decryptFolder(vault: VaultResponse, folder: FolderResponse): Folder {
  const result: Folder = {
    id: folder.id,
    vaultId: folder.vaultId,
    parentFolderId: folder.parentFolderId,
    source: folder,
  };
  if (folder.keyVersion !== vault.currentKeyVersion) return result;
  try {
    ensureVaultKey(vault, folder.keyVersion);
    const document = keyRing.decryptJsonWithVaultKey<Partial<FolderName> | null>(
      vault.id,
      folder.keyVersion,
      fromBase64(folder.encryptedName),
      aadFolder(vault.id, folder.id, folder.keyVersion),
    );
    if (typeof document?.name === 'string' && document.name) result.name = document.name;
  } catch {}
  return result;
}

const byName = (a: Folder, b: Folder) =>
  (a.name ?? '').localeCompare(b.name ?? '', undefined, { sensitivity: 'base' }) ||
  a.id.localeCompare(b.id);

function displayParent(folder: Folder, ids: ReadonlySet<string>) {
  const parent = folder.parentFolderId;
  return parent && parent !== folder.id && ids.has(parent) ? parent : null;
}

function childrenByParent(folders: Folder[]) {
  const ids = new Set(folders.map((folder) => folder.id));
  const children = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const parent = displayParent(folder, ids);
    children.set(parent, [...(children.get(parent) ?? []), folder]);
  }
  for (const list of children.values()) list.sort(byName);
  return children;
}

export function buildFolderTree(folders: Folder[]): FolderNode[] {
  const children = childrenByParent(folders);
  const placed = new Set<string>();

  const build = (parent: string | null): FolderNode[] => {
    const nodes: FolderNode[] = [];
    for (const folder of children.get(parent) ?? []) {
      if (placed.has(folder.id)) continue;
      placed.add(folder.id);
      nodes.push({ folder, children: build(folder.id) });
    }
    return nodes;
  };

  const roots = build(null);
  for (const folder of [...folders].sort(byName)) {
    if (placed.has(folder.id)) continue;
    placed.add(folder.id);
    roots.push({ folder, children: build(folder.id) });
  }
  return roots;
}

export function flattenFolderTree(nodes: FolderNode[], depth = 0): FolderOption[] {
  return nodes.flatMap((node) => [
    { folder: node.folder, depth },
    ...flattenFolderTree(node.children, depth + 1),
  ]);
}

export function folderSubtreeIds(folders: Folder[], folderId: string): Set<string> {
  const children = childrenByParent(folders);
  const ids = new Set<string>([folderId]);
  const pending = [folderId];
  while (pending.length > 0) {
    for (const child of children.get(pending.pop()!) ?? []) {
      if (ids.has(child.id)) continue;
      ids.add(child.id);
      pending.push(child.id);
    }
  }
  return ids;
}

export function folderPath(folders: Folder[], folderId: string): Folder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: Folder[] = [];
  let current = byId.get(folderId);
  while (current && !path.includes(current)) {
    path.unshift(current);
    current = current.parentFolderId ? byId.get(current.parentFolderId) : undefined;
  }
  return path;
}

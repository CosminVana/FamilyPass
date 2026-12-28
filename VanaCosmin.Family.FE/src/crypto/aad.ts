import { CryptoError } from './errors';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function normalizeGuid(id: string): string {
  const lower = id.toLowerCase();
  if (!GUID.test(lower)) throw new CryptoError('Invalid GUID.');
  return lower;
}

function int(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new CryptoError('Invalid integer in context string.');
  return value.toString(10);
}

export const aadAccountKey = (userId: string, accountKeyVersion: number) =>
  `fam/v1/ak/${normalizeGuid(userId)}/${int(accountKeyVersion)}/mp`;

export const aadPrivateKey = (userId: string, kind: 'enc' | 'sig', accountKeyVersion: number) =>
  `fam/v1/sk/${normalizeGuid(userId)}/${kind}/${int(accountKeyVersion)}`;

export const aadContacts = (userId: string, accountKeyVersion: number) =>
  `fam/v1/contacts/${normalizeGuid(userId)}/${int(accountKeyVersion)}`;

export const aadOwnVaultKey = (vaultId: string, vaultKeyVersion: number, userId: string) =>
  `fam/v1/vk/${normalizeGuid(vaultId)}/${int(vaultKeyVersion)}/${normalizeGuid(userId)}`;

export const aadVaultMetadata = (vaultId: string, vaultKeyVersion: number) =>
  `fam/v1/meta/${normalizeGuid(vaultId)}/${int(vaultKeyVersion)}`;

export const aadVaultRoster = (vaultId: string, vaultKeyVersion: number, rosterVersion: number) =>
  `fam/v1/roster/${normalizeGuid(vaultId)}/${int(vaultKeyVersion)}/${int(rosterVersion)}`;

export const aadFolder = (vaultId: string, folderId: string, vaultKeyVersion: number) =>
  `fam/v1/folder/${normalizeGuid(vaultId)}/${normalizeGuid(folderId)}/${int(vaultKeyVersion)}`;

export const aadItemKey = (vaultId: string, itemId: string, vaultKeyVersion: number) =>
  `fam/v1/ik/${normalizeGuid(vaultId)}/${normalizeGuid(itemId)}/${int(vaultKeyVersion)}`;

export const aadItem = (itemId: string, revision: number) =>
  `fam/v1/item/${normalizeGuid(itemId)}/${int(revision)}`;

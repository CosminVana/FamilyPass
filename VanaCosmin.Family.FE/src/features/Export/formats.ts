import {
  assertKdfParamsInRange,
  CryptoError,
  decryptJson,
  deriveMasterKey,
  encryptJson,
  fromBase64,
  KDF_DEFAULTS,
  KDF_SALT_LENGTH,
  type KdfParams,
  randomBytes,
  toBase64,
  wipe,
} from '~/crypto';
import type { ItemPayload } from '~/features/VaultData/itemPayload';

export type ExportFormat = 'encryptedJson' | 'json' | 'csv';

export interface ExportEntry {
  vault: string;
  folder: string | null;
  type: ItemPayload['type'];
  title: string;
  username: string;
  password: string;
  urls: string[];
  notes: string;
  customFields: { name: string; value: string; hidden: boolean }[];
  totpSecret: string | null;
  favorite: boolean;
  updatedAt: string;
}

export interface ExportDocument {
  format: 'family-vault-export';
  version: 1;
  exportedAt: string;
  items: ExportEntry[];
}

export interface EncryptedExportFile {
  format: 'family-vault-export-encrypted';
  version: 1;
  kdf: { algorithm: 'argon2id'; memoryKiB: number; iterations: number; salt: string };
  cipher: 'xchacha20poly1305';
  data: string;
}

export const EXPORT_AAD = 'fam/v1/export/1';

const KIB_PER_MIB = 1024;

export type DeriveKey = (
  password: string,
  salt: Uint8Array,
  params: KdfParams,
) => Promise<Uint8Array>;

export function exportDocument(items: ExportEntry[], exportedAt: Date): ExportDocument {
  return { format: 'family-vault-export', version: 1, exportedAt: exportedAt.toISOString(), items };
}

export const serializeJson = (document: ExportDocument) => JSON.stringify(document, null, 2);

const CSV_COLUMNS = [
  'vault',
  'folder',
  'type',
  'title',
  'username',
  'password',
  'urls',
  'notes',
  'fields',
  'totp',
  'favorite',
  'updated',
] as const;

export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function serializeCsv(items: ExportEntry[]): string {
  const rows = items.map((item) =>
    [
      item.vault,
      item.folder ?? '',
      item.type,
      item.title,
      item.username,
      item.password,
      item.urls.join('\n'),
      item.notes,
      item.customFields.map((field) => `${field.name}: ${field.value}`).join('\n'),
      item.totpSecret ?? '',
      item.favorite ? 'yes' : 'no',
      item.updatedAt,
    ]
      .map(csvCell)
      .join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

export async function encryptExport(
  document: ExportDocument,
  password: string,
  derive: DeriveKey = deriveMasterKey,
): Promise<string> {
  const salt = randomBytes(KDF_SALT_LENGTH);
  const key = await derive(password, salt, KDF_DEFAULTS);
  try {
    const file: EncryptedExportFile = {
      format: 'family-vault-export-encrypted',
      version: 1,
      kdf: {
        algorithm: 'argon2id',
        memoryKiB: KDF_DEFAULTS.memoryMiB * KIB_PER_MIB,
        iterations: KDF_DEFAULTS.iterations,
        salt: toBase64(salt),
      },
      cipher: 'xchacha20poly1305',
      data: toBase64(encryptJson(key, document, EXPORT_AAD)),
    };
    return JSON.stringify(file, null, 2);
  } finally {
    wipe(key);
  }
}

export async function decryptExport(
  text: string,
  password: string,
  derive: DeriveKey = deriveMasterKey,
): Promise<ExportDocument> {
  let file: EncryptedExportFile;
  try {
    file = JSON.parse(text) as EncryptedExportFile;
  } catch {
    throw new CryptoError('Not an export file.');
  }
  if (
    file?.format !== 'family-vault-export-encrypted' ||
    file.version !== 1 ||
    file.cipher !== 'xchacha20poly1305' ||
    file.kdf?.algorithm !== 'argon2id'
  )
    throw new CryptoError('Not an export file.');
  const params = { memoryMiB: file.kdf.memoryKiB / KIB_PER_MIB, iterations: file.kdf.iterations };
  assertKdfParamsInRange(params);

  const key = await derive(password, fromBase64(file.kdf.salt), params);
  try {
    const document = decryptJson<ExportDocument>(key, fromBase64(file.data), EXPORT_AAD);
    if (document?.format !== 'family-vault-export' || !Array.isArray(document.items))
      throw new CryptoError('Not an export file.');
    return document;
  } finally {
    wipe(key);
  }
}

export function exportFileName(format: ExportFormat, at: Date): string {
  const day = at.toISOString().slice(0, 10);
  if (format === 'csv') return `family-vault-${day}.csv`;
  return format === 'encryptedJson'
    ? `family-vault-${day}-encrypted.json`
    : `family-vault-${day}.json`;
}

export const exportMimeType = (format: ExportFormat) =>
  format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json';

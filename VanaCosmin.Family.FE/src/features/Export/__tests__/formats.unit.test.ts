import { beforeAll, describe, expect, it } from 'vitest';

import { CryptoError, initSodium, KDF_DEFAULTS, type KdfParams } from '~/crypto';
import { deriveMasterKeyLowCost } from '~/test/crypto';

import {
  csvCell,
  decryptExport,
  type EncryptedExportFile,
  encryptExport,
  type ExportDocument,
  exportDocument,
  type ExportEntry,
  exportFileName,
  serializeCsv,
  serializeJson,
} from '../formats';
import { exportReport } from '../useExport';

beforeAll(() => initSodium());

const usedParams: KdfParams[] = [];
const lowCost = (password: string, salt: Uint8Array, params: KdfParams) => {
  usedParams.push(params);
  return Promise.resolve(deriveMasterKeyLowCost(password, salt));
};

const entry = (overrides: Partial<ExportEntry> = {}): ExportEntry => ({
  vault: 'My vault',
  folder: null,
  type: 'login',
  title: 'Netflix',
  username: 'family@example.com',
  password: 'correct horse',
  urls: ['https://netflix.com'],
  notes: '',
  customFields: [],
  totpSecret: null,
  favorite: false,
  updatedAt: '2026-12-01T10:00:00Z',
  ...overrides,
});

const AT = new Date('2026-12-27T09:30:00Z');

describe('CSV', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('defuses cells a spreadsheet would run as formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('writes a header and one row per item', () => {
    const csv = serializeCsv([
      entry({
        folder: 'Streaming',
        urls: ['https://a.example', 'https://b.example'],
        customFields: [{ name: 'PIN', value: '1234', hidden: true }],
        favorite: true,
      }),
    ]);

    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      'vault,folder,type,title,username,password,urls,notes,fields,totp,favorite,updated',
    );
    expect(lines[1]).toBe(
      'My vault,Streaming,login,Netflix,family@example.com,correct horse,"https://a.example\nhttps://b.example",,PIN: 1234,,yes,2026-12-01T10:00:00Z',
    );
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});

describe('JSON', () => {
  it('is a versioned document with every entry', () => {
    const parsed = JSON.parse(
      serializeJson(exportDocument([entry(), entry({ title: 'Bank' })], AT)),
    ) as ExportDocument;

    expect(parsed).toMatchObject({
      format: 'family-vault-export',
      version: 1,
      exportedAt: '2026-12-27T09:30:00.000Z',
    });
    expect(parsed.items.map((item) => item.title)).toEqual(['Netflix', 'Bank']);
  });
});

describe('encrypted export', () => {
  it('round-trips with the file password and holds no plaintext', async () => {
    const document = exportDocument(
      [entry(), entry({ title: 'Bank', password: 's3cret-bank' })],
      AT,
    );

    const file = await encryptExport(document, 'tidal-ember-gravel-forty', lowCost);

    expect(file).not.toContain('Netflix');
    expect(file).not.toContain('s3cret-bank');
    expect(JSON.parse(file) as EncryptedExportFile).toMatchObject({
      format: 'family-vault-export-encrypted',
      version: 1,
      cipher: 'xchacha20poly1305',
      kdf: {
        algorithm: 'argon2id',
        memoryKiB: KDF_DEFAULTS.memoryMiB * 1024,
        iterations: KDF_DEFAULTS.iterations,
      },
    });
    expect(usedParams.at(-1)).toEqual(KDF_DEFAULTS);
    expect(await decryptExport(file, 'tidal-ember-gravel-forty', lowCost)).toEqual(document);
  });

  it('refuses a wrong password', async () => {
    const file = await encryptExport(
      exportDocument([entry()], AT),
      'tidal-ember-gravel-forty',
      lowCost,
    );

    await expect(decryptExport(file, 'wrong password', lowCost)).rejects.toBeInstanceOf(
      CryptoError,
    );
  });

  it('refuses other files and parameters outside the range before deriving', async () => {
    const file = JSON.parse(
      await encryptExport(exportDocument([entry()], AT), 'tidal-ember-gravel-forty', lowCost),
    ) as EncryptedExportFile;
    const count = usedParams.length;

    await expect(decryptExport('not json', 'x', lowCost)).rejects.toBeInstanceOf(CryptoError);
    await expect(
      decryptExport(JSON.stringify({ ...file, format: 'other' }), 'x', lowCost),
    ).rejects.toBeInstanceOf(CryptoError);
    await expect(
      decryptExport(
        JSON.stringify({ ...file, kdf: { ...file.kdf, memoryKiB: 1024 } }),
        'x',
        lowCost,
      ),
    ).rejects.toBeInstanceOf(CryptoError);
    expect(usedParams).toHaveLength(count);
  });
});

describe('file names and report', () => {
  it('names the file by format and day', () => {
    expect(exportFileName('encryptedJson', AT)).toBe('family-vault-2026-12-27-encrypted.json');
    expect(exportFileName('json', AT)).toBe('family-vault-2026-12-27.json');
    expect(exportFileName('csv', AT)).toBe('family-vault-2026-12-27.csv');
  });

  it('reports only the format and the counts', () => {
    expect(exportReport('csv', 12, 2)).toEqual({
      action: 'export',
      format: 'csv',
      count: 12,
      vaultCount: 2,
    });
  });
});

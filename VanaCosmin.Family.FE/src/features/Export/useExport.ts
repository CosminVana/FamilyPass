import { opensAccount } from '~/features/Unlock';
import {
  type ReportActivityInput,
  useLazyAccountKeysQuery,
  useReportActivityMutation,
} from '~/store';

import { downloadFile } from './download';
import {
  encryptExport,
  exportDocument,
  type ExportEntry,
  exportFileName,
  type ExportFormat,
  exportMimeType,
  serializeCsv,
  serializeJson,
} from './formats';

export interface ExportRequest {
  masterPassword: string;
  format: ExportFormat;
  entries: ExportEntry[];
  vaultCount: number;
  filePassword?: string;
}

export type ExportResult =
  | { status: 'done'; reported: boolean }
  | { status: 'wrongMasterPassword' }
  | { status: 'failed' };

export const exportReport = (
  format: ExportFormat,
  count: number,
  vaultCount: number,
): ReportActivityInput => ({ action: 'export', format, count, vaultCount });

export async function buildExportFile(
  format: ExportFormat,
  entries: ExportEntry[],
  at: Date,
  filePassword?: string,
): Promise<string> {
  if (format === 'csv') return serializeCsv(entries);
  const document = exportDocument(entries, at);
  if (format === 'json') return serializeJson(document);
  if (!filePassword) throw new Error('A file password is required.');
  return encryptExport(document, filePassword);
}

export const useExport = () => {
  const [loadKeys] = useLazyAccountKeysQuery();
  const [report] = useReportActivityMutation();

  return async (request: ExportRequest): Promise<ExportResult> => {
    try {
      if (!(await opensAccount(request.masterPassword, await loadKeys().unwrap())))
        return { status: 'wrongMasterPassword' };
    } catch {
      return { status: 'failed' };
    }

    const at = new Date();
    try {
      const content = await buildExportFile(
        request.format,
        request.entries,
        at,
        request.filePassword,
      );
      downloadFile(exportFileName(request.format, at), content, exportMimeType(request.format));
    } catch {
      return { status: 'failed' };
    }

    try {
      await report(
        exportReport(request.format, request.entries.length, request.vaultCount),
      ).unwrap();
      return { status: 'done', reported: true };
    } catch {
      return { status: 'done', reported: false };
    }
  };
};

import type { FolderActionResult } from '~/hooks/useFolders';

export const FAILURE_TEXT: Record<Exclude<FolderActionResult, 'done'>, string> = {
  locked: 'folderLocked',
  forbidden: 'folderForbidden',
  conflict: 'folderConflict',
  invalid: 'folderInvalidParent',
  failed: 'folderSaveFailed',
};

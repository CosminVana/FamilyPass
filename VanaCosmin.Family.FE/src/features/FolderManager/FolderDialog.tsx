import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
} from '@mui/material';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import {
  buildFolderTree,
  flattenFolderTree,
  type Folder,
  type FolderActionResult,
  type FolderInput,
  folderSubtreeIds,
  MAX_FOLDER_NAME_LENGTH,
} from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

import { FAILURE_TEXT } from './common';

const TOP_LEVEL = '';

const folderFormSchema = z.object({
  name: z
    .string()
    .max(MAX_FOLDER_NAME_LENGTH, 'folderNameTooLong')
    .refine((value) => value.trim().length > 0, 'folderNameRequired'),
  parentFolderId: z.string(),
});

type FolderFormValues = z.infer<typeof folderFormSchema>;

type Props = {
  mode: 'create' | 'edit';
  vault: VaultSummary;
  folders: Folder[];
  folder?: Folder;
  initialParentId?: string | null;
  onClose: () => void;
  onSubmit: (input: FolderInput) => Promise<FolderActionResult>;
};

export const FolderDialog = ({
  mode,
  vault,
  folders,
  folder,
  initialParentId = null,
  onClose,
  onSubmit,
}: Props) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<FolderActionResult, 'done'>>();

  const { control, handleSubmit } = useForm<FolderFormValues>({
    mode: 'onTouched',
    resolver: zodResolver(folderFormSchema),
    defaultValues: {
      name: folder?.name ?? '',
      parentFolderId: (mode === 'edit' ? folder?.parentFolderId : initialParentId) ?? TOP_LEVEL,
    },
  });

  const excluded = folder ? folderSubtreeIds(folders, folder.id) : new Set<string>();
  const parents = flattenFolderTree(buildFolderTree(folders)).filter(
    (option) => !excluded.has(option.folder.id),
  );

  const submit = async (values: FolderFormValues) => {
    setBusy(true);
    setProblem(undefined);
    const result = await onSubmit({
      name: values.name.trim(),
      parentFolderId: values.parentFolderId || null,
    });
    setBusy(false);
    if (result === 'done') onClose();
    else setProblem(result);
  };

  const title = mode === 'create' ? t('folderCreateTitle') : t('folderEditTitle');

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <form noValidate onSubmit={handleSubmit(submit)} aria-label={title}>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            {problem && <Alert severity="error">{t(FAILURE_TEXT[problem])}</Alert>}
            {mode === 'create' && vault.type !== 'Personal' && (
              <Alert severity="info">{t('folderSharedHint')}</Alert>
            )}
            <Controller
              name="name"
              control={control}
              render={({ field, fieldState }) => (
                <AppTextField
                  {...field}
                  label={t('folderName')}
                  required
                  fullWidth
                  autoFocus
                  autoComplete="off"
                  disabled={busy}
                  error={!!fieldState.error}
                  helperText={fieldState.error?.message && t(fieldState.error.message)}
                />
              )}
            />
            <Controller
              name="parentFolderId"
              control={control}
              render={({ field }) => (
                <AppTextField
                  {...field}
                  select
                  label={t('folderParent')}
                  fullWidth
                  disabled={busy}
                  helperText={t('folderTidyHint')}
                >
                  <MenuItem value={TOP_LEVEL}>{t('folderTopLevel')}</MenuItem>
                  {parents.map(({ folder: option, depth }) => (
                    <MenuItem key={option.id} value={option.id} sx={{ pl: 2 + depth * 2 }}>
                      {option.name ?? t('folderUnnamed')}
                    </MenuItem>
                  ))}
                </AppTextField>
              )}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <AppButton variant="text" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </AppButton>
          <AppButton type="submit" disabled={busy}>
            {mode === 'create' ? t('folderCreate') : t('save')}
          </AppButton>
        </DialogActions>
      </form>
    </Dialog>
  );
};

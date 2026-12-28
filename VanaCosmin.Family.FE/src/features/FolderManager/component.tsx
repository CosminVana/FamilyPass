import {
  CreateNewFolderOutlined,
  DeleteOutlineRounded,
  DriveFileRenameOutlineRounded,
  FolderOutlined,
} from '@mui/icons-material';
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppSnackbar } from '~/components/AppSnackbar';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { type Folder, useFolderActions } from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

import { FAILURE_TEXT } from './common';
import { FolderDialog } from './FolderDialog';

type Props = {
  vault: VaultSummary;
  folders: Folder[];
  current?: Folder;
  onDeleted?: (parentFolderId: string | null) => void;
};

type Open = 'create' | 'edit' | 'delete';
type Notice = { severity: 'success' | 'error'; text: string };

export const FolderMenu = ({ vault, folders, current, onDeleted }: Props) => {
  const { t } = useTranslation();
  const { create, update, remove } = useFolderActions();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState<Open>();
  const [notice, setNotice] = useState<Notice>();

  if (vault.permission === 'View') return null;

  const name = (folder?: Folder) => folder?.name ?? t('folderUnnamed');
  const parent = current?.parentFolderId
    ? folders.find((folder) => folder.id === current.parentFolderId)
    : undefined;

  const choose = (next: Open) => {
    setAnchor(null);
    setOpen(next);
  };

  const confirmDelete = async () => {
    setOpen(undefined);
    if (!current) return;
    const result = await remove(current);
    if (result === 'done') {
      setNotice({ severity: 'success', text: t('folderDeleted') });
      onDeleted?.(current.parentFolderId);
    } else {
      setNotice({ severity: 'error', text: t(FAILURE_TEXT[result]) });
    }
  };

  return (
    <>
      <Tooltip title={t('folderActions')}>
        <IconButton
          aria-label={t('folderActions')}
          aria-haspopup="menu"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <FolderOutlined />
        </IconButton>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        slotProps={{ list: { 'aria-label': t('folderActions') } }}
      >
        <MenuItem onClick={() => choose('create')}>
          <ListItemIcon>
            <CreateNewFolderOutlined fontSize="small" />
          </ListItemIcon>
          <ListItemText>{current ? t('folderNewSub') : t('folderNew')}</ListItemText>
        </MenuItem>
        {current && (
          <MenuItem onClick={() => choose('edit')}>
            <ListItemIcon>
              <DriveFileRenameOutlineRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('folderEdit')}</ListItemText>
          </MenuItem>
        )}
        {current && (
          <MenuItem onClick={() => choose('delete')}>
            <ListItemIcon>
              <DeleteOutlineRounded fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('folderDelete')}</ListItemText>
          </MenuItem>
        )}
      </Menu>

      {open === 'create' && (
        <FolderDialog
          mode="create"
          vault={vault}
          folders={folders}
          initialParentId={current?.id ?? null}
          onClose={() => setOpen(undefined)}
          onSubmit={async (input) => {
            const result = await create(vault.id, input);
            if (result === 'done') setNotice({ severity: 'success', text: t('folderCreated') });
            return result;
          }}
        />
      )}
      {open === 'edit' && current && (
        <FolderDialog
          mode="edit"
          vault={vault}
          folders={folders}
          folder={current}
          onClose={() => setOpen(undefined)}
          onSubmit={async (input) => {
            const result = await update(current, input);
            if (result === 'done') setNotice({ severity: 'success', text: t('folderSaved') });
            return result;
          }}
        />
      )}
      <ConfirmationDialog
        open={open === 'delete'}
        onCancel={() => setOpen(undefined)}
        onConfirm={() => void confirmDelete()}
        confirmBtnLabel={t('folderDelete')}
        confirmBtnColor="error"
      >
        {t('folderDeleteConfirm', {
          name: name(current),
          target: parent ? name(parent) : t('folderTopLevel'),
        })}
      </ConfirmationDialog>

      <AppSnackbar
        open={!!notice}
        severity={notice?.severity ?? 'success'}
        onClose={() => setNotice(undefined)}
      >
        {notice?.text}
      </AppSnackbar>
    </>
  );
};

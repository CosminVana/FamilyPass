import { DeleteSweepRounded, MoreVertRounded } from '@mui/icons-material';
import { Alert, Box, Button, IconButton, Menu, MenuItem, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppSnackbar } from '~/components/AppSnackbar';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import {
  emptyTrashPlan,
  failedVaults,
  retentionDays,
  type TrashedListItem,
  TrashList,
} from '~/features/TrashList';
import { type DecryptedItem, useAllDecryptedItems } from '~/features/VaultData';
import { type TrashResult, useItemTrash } from '~/hooks/useItemTrash';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useNavLayout } from '~/hooks/useNavLayout';

const DEFAULT_RETENTION_DAYS = 30;

type Outcome = { severity: 'success' | 'error'; text: string };

const SPECIFIC_FAILURE = { locked: 'trashLocked', forbidden: 'trashForbidden' } as const;

const toListItem = (item: DecryptedItem, damagedTitle: string): TrashedListItem => ({
  id: item.id,
  vaultId: item.vaultId,
  title: item.status === 'ok' ? item.payload.title : damagedTitle,
  type: item.status === 'ok' ? item.payload.type : 'login',
  damaged: item.status === 'failed',
  deletedAt: item.source.deletedAt ?? item.source.updatedAt,
  deletedByUserId: item.source.deletedByUserId,
  purgeAt: item.source.purgeAt,
});

export const Trash = () => {
  const { t } = useTranslation();
  const data = useAllDecryptedItems({ deleted: true });
  const { restore, purge, emptyTrash } = useItemTrash();
  const isXs = useNavLayout() === 'bottom';
  const unlocked = useKeyRingUnlocked();
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [now] = useState(() => Date.now());
  const [deleting, setDeleting] = useState<TrashedListItem>();
  const [busyId, setBusyId] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();

  const items = data.items
    .map((item) => toListItem(item, t('itemDamagedTitle')))
    .toSorted((a, b) => b.deletedAt.localeCompare(a.deletedAt));

  const finish = (result: TrashResult, success: string, failure: string) => {
    setOutcome(
      result === 'done'
        ? { severity: 'success', text: t(success) }
        : {
            severity: 'error',
            text: t(result === 'failed' ? failure : SPECIFIC_FAILURE[result]),
          },
    );
  };

  const run = async (
    item: TrashedListItem,
    action: typeof restore,
    success: string,
    failure: string,
  ) => {
    setBusyId(item.id);
    const result = await action({ vaultId: item.vaultId, id: item.id });
    setBusyId(undefined);
    finish(result, success, failure);
  };

  const confirmDelete = async () => {
    const item = deleting;
    setDeleting(undefined);
    if (item) await run(item, purge, 'trashPurged', 'trashPurgeFailed');
  };

  const plan = emptyTrashPlan(data.items, data.vaults);

  const runEmpty = async () => {
    setConfirmEmpty(false);
    setEmptying(true);
    const results = [];
    for (const vaultId of plan.vaultIds)
      results.push({ vaultId, result: await emptyTrash(vaultId) });
    setEmptying(false);
    const failed = failedVaults(results);
    if (failed.length === 0) {
      setOutcome({ severity: 'success', text: t('trashEmptied') });
      return;
    }
    const names = failed
      .map((id) => data.vaults.find((vault) => vault.id === id)?.name ?? t('vaultUnnamed'))
      .join(', ');
    setOutcome({ severity: 'error', text: t('trashEmptyFailed', { vaults: names }) });
  };

  const emptyAction =
    plan.count === 0 || data.isLoading ? undefined : isXs ? (
      <>
        <Tooltip title={t('itemMoreActions')}>
          <IconButton
            aria-label={t('itemMoreActions')}
            aria-haspopup="menu"
            onClick={(event) => setMenuAnchor(event.currentTarget)}
          >
            <MoreVertRounded />
          </IconButton>
        </Tooltip>
        <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
          <MenuItem
            disabled={emptying}
            sx={{ color: 'error.main' }}
            onClick={() => {
              setMenuAnchor(null);
              setConfirmEmpty(true);
            }}
          >
            {t('trashEmptyAction')}
          </MenuItem>
        </Menu>
      </>
    ) : (
      <Button
        color="error"
        startIcon={<DeleteSweepRounded />}
        disabled={emptying}
        onClick={() => setConfirmEmpty(true)}
      >
        {t('trashEmptyAction')}
      </Button>
    );

  const retry = (
    <Button color="inherit" size="small" onClick={data.refetch}>
      {t('tryAgain')}
    </Button>
  );

  return (
    <AppPage title={t('screenTrash')} backTo="/items" actions={emptyAction}>
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>
        {data.isError ? (
          <Alert severity="error" action={retry}>
            {t('trashLoadFailed')}
          </Alert>
        ) : (
          <>
            {data.failedVaultIds.length > 0 && (
              <Alert severity="warning" action={retry} sx={{ mb: 2 }}>
                {t('itemsSomeVaultsFailed', { count: data.failedVaultIds.length })}
              </Alert>
            )}
            <TrashList
              items={items}
              vaults={data.vaults}
              isLoading={data.isLoading}
              currentUserId={unlocked ? keyRing.userId : undefined}
              retentionDays={retentionDays(items, DEFAULT_RETENTION_DAYS)}
              now={now}
              busyId={busyId}
              onRestore={(item) => run(item, restore, 'itemTrashRestored', 'trashRestoreFailed')}
              onDelete={setDeleting}
            />
          </>
        )}
      </Box>

      <ConfirmationDialog
        open={!!deleting}
        onCancel={() => setDeleting(undefined)}
        onConfirm={confirmDelete}
        confirmBtnLabel={t('trashDeleteNowAction')}
        confirmBtnColor="error"
      >
        {t('trashDeleteNowConfirm', { title: deleting?.title })}
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirmEmpty}
        onCancel={() => setConfirmEmpty(false)}
        onConfirm={() => void runEmpty()}
        confirmBtnLabel={t('trashEmptyAction')}
        confirmBtnColor="error"
      >
        {t('trashEmptyConfirm', { count: plan.count })}
      </ConfirmationDialog>

      <AppSnackbar
        open={!!outcome}
        severity={outcome?.severity ?? 'success'}
        onClose={() => setOutcome(undefined)}
      >
        {outcome?.text}
      </AppSnackbar>
    </AppPage>
  );
};

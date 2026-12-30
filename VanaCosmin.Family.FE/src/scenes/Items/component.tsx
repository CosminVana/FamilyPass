import {
  AddRounded,
  DeleteOutlineRounded,
  LockOpenRounded,
  PasswordRounded,
  VpnKeyRounded,
} from '@mui/icons-material';
import {
  Alert,
  Badge,
  Box,
  Button,
  IconButton,
  Paper,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useMatch, useNavigate, useSearchParams } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { EmptyState } from '~/components/EmptyState';
import { FavoriteToggle } from '~/components/FavoriteToggle';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { FolderMenu } from '~/features/FolderManager';
import { ItemDetails, ItemMenu } from '~/features/ItemDetails';
import { ItemList } from '~/features/ItemList';
import {
  type BrokenItem,
  type DecryptedItem,
  useAllDecryptedItems,
  type VaultItem,
} from '~/features/VaultData';
import { useFolders } from '~/hooks/useFolders';
import { type FavoriteResult, useItemFavorite } from '~/hooks/useItemFavorite';
import { type TrashResult, useItemTrash } from '~/hooks/useItemTrash';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useNavLayout } from '~/hooks/useNavLayout';
import { useVaultMemberNames } from '~/hooks/useVaultMemberNames';
import { useTrashCount } from '~/hooks/useVaultSummaries';
import type { ItemRef } from '~/store';

const isOk = (item: DecryptedItem): item is VaultItem => item.status === 'ok';
const isDamaged = (item: DecryptedItem): item is BrokenItem => item.status === 'failed';

type Notice = { severity: 'success' | 'warning' | 'error'; text: string; undo?: ItemRef };

const noticeKey = (state: unknown) =>
  state && typeof state === 'object' && 'notice' in state && typeof state.notice === 'string'
    ? state.notice
    : undefined;

const failureText = (result: Exclude<TrashResult, 'done'>, failed: string) =>
  result === 'locked' ? 'trashLocked' : result === 'forbidden' ? 'trashForbidden' : failed;

const FAVORITE_FAILURE_TEXT: Record<Exclude<FavoriteResult, 'done'>, string> = {
  locked: 'favoriteLocked',
  forbidden: 'favoriteForbidden',
  failed: 'favoriteFailed',
};

export const Items = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const split = useMediaQuery(theme.breakpoints.up('lg'));
  const unlocked = useKeyRingUnlocked();
  const layout = useNavLayout();
  const trashCount = useTrashCount();
  const location = useLocation();
  const { search } = location;
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const itemId = useMatch('/items/:itemId')?.params.itemId;
  const [query, setQuery] = useState('');
  const data = useAllDecryptedItems();

  const vaultFilter = searchParams.get('vault') ?? undefined;
  const favoritesOnly = searchParams.get('filter') === 'favorites';
  const setFilter = (name: 'vault' | 'folder' | 'filter', value: string | undefined) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name === 'vault') next.delete('folder');
        return next;
      },
      { replace: true },
    );
  const setVaultFilter = (vaultId: string | undefined) => setFilter('vault', vaultId);
  const setFolderFilter = (folderId: string | undefined) => setFilter('folder', folderId);
  const setFavoritesOnly = (on: boolean) => setFilter('filter', on ? 'favorites' : undefined);

  const folderVault = vaultFilter
    ? data.vaults.find((vault) => vault.id === vaultFilter)
    : data.vaults.length === 1
      ? data.vaults[0]
      : undefined;
  const { folders } = useFolders(folderVault ? [folderVault.id] : []);
  const currentFolder = folders.find((folder) => folder.id === searchParams.get('folder'));
  const folderFilter = currentFolder?.id;
  const newItemParams = new URLSearchParams();
  if (vaultFilter) newItemParams.set('vault', vaultFilter);
  if (folderVault && folderFilter) {
    newItemParams.set('vault', folderVault.id);
    newItemParams.set('folder', folderFilter);
  }
  const newItemQuery = newItemParams.toString();
  const newItemTo = newItemQuery ? `/items/new?${newItemQuery}` : '/items/new';

  const readable = data.items.filter(isOk);
  const damaged = data.items.filter(isDamaged);
  const firstRun = !data.isLoading && !data.isError && data.items.length === 0 && !vaultFilter;
  const sideBySide = split && !firstRun;
  const current = itemId ? data.items.find((item) => item.id === itemId) : undefined;
  const currentVault = current && data.vaults.find((vault) => vault.id === current.vaultId);
  const { nameOf } = useVaultMemberNames(currentVault?.id, {
    skip: !currentVault || currentVault.type === 'Personal',
  });
  const currentUserId = unlocked ? keyRing.userId : undefined;
  const { trash, restore } = useItemTrash();
  const { setFavorite } = useItemFavorite();
  const [trashing, setTrashing] = useState<DecryptedItem>();
  const [notice, setNotice] = useState<Notice | undefined>(() => {
    const key = noticeKey(location.state as unknown);
    return key ? { severity: 'warning', text: t(key) } : undefined;
  });

  const confirmTrash = async () => {
    const item = trashing;
    setTrashing(undefined);
    if (!item) return;

    const ref = { vaultId: item.vaultId, id: item.id };
    const result = await trash(ref);
    if (result === 'done') {
      void navigate(`/items${search}`);
      setNotice({ severity: 'success', text: t('itemTrashed'), undo: ref });
    } else {
      setNotice({ severity: 'error', text: t(failureText(result, 'trashFailed')) });
    }
  };

  const changeFavorite = async (ref: ItemRef, isFavorite: boolean) => {
    const result = await setFavorite({ vaultId: ref.vaultId, id: ref.id }, isFavorite);
    if (result !== 'done') setNotice({ severity: 'error', text: t(FAVORITE_FAILURE_TEXT[result]) });
  };

  const undoTrash = async (ref: ItemRef) => {
    setNotice(undefined);
    const result = await restore(ref);
    setNotice(
      result === 'done'
        ? { severity: 'success', text: t('itemTrashRestored') }
        : { severity: 'error', text: t(failureText(result, 'trashRestoreFailed')) },
    );
  };

  const undo = notice?.undo;
  const trashUi = (
    <>
      <ConfirmationDialog
        open={!!trashing}
        onCancel={() => setTrashing(undefined)}
        onConfirm={confirmTrash}
        confirmBtnLabel={t('itemMoveToTrash')}
        confirmBtnColor="error"
      >
        {trashing && isDamaged(trashing)
          ? t('itemDamagedTrashConfirm')
          : t('itemTrashConfirm', { title: trashing?.payload.title })}
      </ConfirmationDialog>
      <AppSnackbar
        open={!!notice}
        severity={notice?.severity ?? 'success'}
        onClose={() => setNotice(undefined)}
        action={
          undo ? (
            <Button color="inherit" size="small" onClick={() => void undoTrash(undo)}>
              {t('itemTrashUndo')}
            </Button>
          ) : undefined
        }
      >
        {notice?.text}
      </AppSnackbar>
    </>
  );

  const retry = (
    <Button color="inherit" size="small" onClick={data.refetch}>
      {t('tryAgain')}
    </Button>
  );

  const list = data.isError ? (
    <Alert severity="error" action={retry}>
      {t('itemsLoadFailed')}
    </Alert>
  ) : (
    <>
      {data.failedVaultIds.length > 0 && (
        <Alert severity="warning" action={retry} sx={{ mb: 1.5 }}>
          {t('itemsSomeVaultsFailed', { count: data.failedVaultIds.length })}
        </Alert>
      )}
      <ItemList
        items={readable}
        damaged={damaged.map((item) => ({ ...item, folderId: item.source.folderId }))}
        vaults={data.vaults}
        vaultFilter={vaultFilter}
        onVaultFilterChange={setVaultFilter}
        folders={folders}
        folderFilter={folderFilter}
        onFolderFilterChange={setFolderFilter}
        folderFilterMenu={layout !== 'drawer'}
        favoritesOnly={favoritesOnly}
        onFavoritesOnlyChange={setFavoritesOnly}
        favoritesChip={layout !== 'drawer' || favoritesOnly}
        onFavoriteChange={
          layout === 'drawer'
            ? (item, isFavorite) => void changeFavorite(item, isFavorite)
            : undefined
        }
        folderActions={
          folderVault && (
            <FolderMenu
              vault={folderVault}
              folders={folders}
              current={currentFolder}
              onDeleted={(parentId) => setFolderFilter(parentId ?? undefined)}
            />
          )
        }
        query={query}
        onQueryChange={setQuery}
        isLoading={data.isLoading}
        selectedId={itemId}
        itemTo={(id) => `/items/${id}${search}`}
        newItemTo={newItemTo}
      />
    </>
  );

  const detail = !itemId ? (
    <Stack alignItems="center" textAlign="center" sx={{ py: 8, color: 'text.secondary' }}>
      <VpnKeyRounded aria-hidden="true" sx={{ fontSize: 48, mb: 1 }} />
      <Typography variant="subtitle1" color="text.primary">
        {t('itemSelectPrompt')}
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        {t('itemsSummary', { count: readable.length + damaged.length })}
      </Typography>
    </Stack>
  ) : data.isLoading || (!current && data.isFetching) ? (
    <Box aria-busy="true" aria-label={t('itemLoading')}>
      <Skeleton width="50%" height={32} />
      <Skeleton height={56} />
      <Skeleton height={56} />
    </Box>
  ) : current && isOk(current) ? (
    <ItemDetails
      key={current.id}
      item={current}
      vault={currentVault}
      currentUserId={currentUserId}
      memberName={nameOf}
      withHeader={sideBySide}
      onMoveToTrash={() => setTrashing(current)}
      isFavorite={current.isFavorite}
      onFavoriteChange={(isFavorite) => void changeFavorite(current, isFavorite)}
    />
  ) : (
    <EmptyState
      art={<LockOpenRounded sx={{ fontSize: 48 }} />}
      title={current ? t('itemDamagedTitle') : t('itemNotFoundTitle')}
      description={current ? t('itemDamagedText') : t('itemNotFoundText')}
      actions={
        <>
          <Button component={Link} to={`/items${search}`} variant="outlined">
            {t('itemBackToList')}
          </Button>
          {current && currentVault && currentVault.permission !== 'View' && (
            <Button color="error" variant="outlined" onClick={() => setTrashing(current)}>
              {t('itemMoveToTrash')}
            </Button>
          )}
        </>
      }
    />
  );

  if (itemId && !sideBySide) {
    return (
      <>
        <AppPage
          title={current && isOk(current) ? current.payload.title : t('screenItem')}
          backTo={`/items${search}`}
          actions={
            current && isOk(current) ? (
              <>
                <FavoriteToggle
                  isFavorite={current.isFavorite}
                  onChange={(isFavorite) => void changeFavorite(current, isFavorite)}
                />
                <ItemMenu
                  itemId={current.id}
                  vault={currentVault}
                  onMoveToTrash={() => setTrashing(current)}
                  isFavorite={current.isFavorite}
                  onFavoriteChange={(isFavorite) => void changeFavorite(current, isFavorite)}
                />
              </>
            ) : undefined
          }
        >
          <Box sx={{ maxWidth: 720, mx: 'auto' }}>{detail}</Box>
        </AppPage>
        {trashUi}
      </>
    );
  }

  return (
    <>
      <AppPage
        title={t('screenItems')}
        actions={
          layout === 'drawer' ? undefined : (
            <>
              {layout === 'bottom' && (
                <Tooltip title={t('screenGenerator')}>
                  <IconButton component={Link} to="/generator" aria-label={t('screenGenerator')}>
                    <PasswordRounded />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title={t('screenTrash')}>
                <IconButton
                  component={Link}
                  to="/items/trash"
                  aria-label={
                    trashCount ? t('trashWithCount', { count: trashCount }) : t('screenTrash')
                  }
                >
                  <Badge badgeContent={trashCount} color="primary" invisible={!trashCount}>
                    <DeleteOutlineRounded />
                  </Badge>
                </IconButton>
              </Tooltip>
            </>
          )
        }
        primaryAction={{ label: t('screenNewItem'), icon: <AddRounded />, to: newItemTo }}
      >
        {sideBySide ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(360px, 440px) minmax(0, 1fr)',
              gap: 3,
              alignItems: 'start',
            }}
          >
            <Box>{list}</Box>
            <Paper variant="outlined" sx={{ p: 3, position: 'sticky', top: 88 }}>
              {detail}
            </Paper>
          </Box>
        ) : (
          <Box sx={{ maxWidth: 720, mx: 'auto' }}>{list}</Box>
        )}
      </AppPage>
      {trashUi}
    </>
  );
};

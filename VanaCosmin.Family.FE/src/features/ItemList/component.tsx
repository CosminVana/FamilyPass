import {
  ArrowDropDownRounded,
  CloseRounded,
  ContentCopyRounded,
  ErrorOutlineRounded,
  FolderOutlined,
  Inventory2Rounded,
  SearchRounded,
  StarBorderRounded,
  StarRounded,
} from '@mui/icons-material';
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { EmptyState } from '~/components/EmptyState';
import { FavoriteToggle } from '~/components/FavoriteToggle';
import { ItemTile } from '~/components/ItemTile';
import { VaultLabel } from '~/components/VaultLabel';
import { useCopy } from '~/hooks/useClipboard';
import {
  buildFolderTree,
  flattenFolderTree,
  type Folder,
  folderPath,
  folderSubtreeIds,
} from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

import { buildSearchIndex, byTitle, type ListedItem, searchIndex } from './search';

type Props = {
  items: ListedItem[];
  damaged: { id: string; vaultId: string; folderId?: string | null }[];
  vaults: VaultSummary[];
  vaultFilter?: string;
  onVaultFilterChange: (vaultId: string | undefined) => void;
  hideVaultFilter?: boolean;
  folders?: Folder[];
  folderFilter?: string;
  onFolderFilterChange?: (folderId: string | undefined) => void;
  folderFilterMenu?: boolean;
  folderActions?: ReactNode;
  favoritesOnly?: boolean;
  onFavoritesOnlyChange?: (favoritesOnly: boolean) => void;
  favoritesChip?: boolean;
  onFavoriteChange?: (item: ListedItem, isFavorite: boolean) => void;
  query: string;
  onQueryChange: (query: string) => void;
  isLoading: boolean;
  selectedId?: string;
  itemTo: (itemId: string) => string;
  newItemTo: string;
};

const SKELETON_ROWS = 6;

export const ItemList = ({
  items,
  damaged,
  vaults,
  vaultFilter,
  onVaultFilterChange,
  hideVaultFilter = false,
  folders = [],
  folderFilter,
  onFolderFilterChange,
  folderFilterMenu = false,
  folderActions,
  favoritesOnly = false,
  onFavoritesOnlyChange,
  favoritesChip = false,
  onFavoriteChange,
  query,
  onQueryChange,
  isLoading,
  selectedId,
  itemTo,
  newItemTo,
}: Props) => {
  const { t } = useTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [folderMenuAnchor, setFolderMenuAnchor] = useState<HTMLElement | null>(null);
  const { copy, result, clearSeconds, dismiss } = useCopy();

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  const index = useMemo(() => buildSearchIndex(items), [items]);
  const deferredQuery = useDeferredValue(query);
  const vaultsById = useMemo(() => new Map(vaults.map((vault) => [vault.id, vault])), [vaults]);
  const selectedVault = vaultFilter ? vaultsById.get(vaultFilter) : undefined;

  const folderOptions = useMemo(() => flattenFolderTree(buildFolderTree(folders)), [folders]);
  const folderIds = useMemo(
    () => (folderFilter ? folderSubtreeIds(folders, folderFilter) : undefined),
    [folders, folderFilter],
  );
  const inFolder = (item: { folderId?: string | null }) =>
    !folderIds || (!!item.folderId && folderIds.has(item.folderId));

  const matches = useMemo(() => {
    const found = deferredQuery.trim() ? searchIndex(index, deferredQuery) : items;
    return found
      .filter((item) => !vaultFilter || item.vaultId === vaultFilter)
      .filter((item) => !folderIds || (!!item.folderId && folderIds.has(item.folderId)))
      .filter((item) => !favoritesOnly || item.isFavorite)
      .toSorted(byTitle);
  }, [index, items, deferredQuery, vaultFilter, folderIds, favoritesOnly]);
  const shownDamaged = favoritesOnly
    ? []
    : damaged.filter((item) => (!vaultFilter || item.vaultId === vaultFilter) && inFolder(item));
  const searching = query.trim() !== '';
  const favorites = searching || favoritesOnly ? [] : matches.filter((item) => item.isFavorite);

  const vaultName = (vault?: VaultSummary) => vault?.name ?? t('vaultUnnamed');
  const folderName = (folder?: Folder) => folder?.name ?? t('folderUnnamed');
  const selectedFolderLabel = folderFilter
    ? folderPath(folders, folderFilter).map(folderName).join(' / ') || t('folderUnnamed')
    : t('itemsAllFolders');
  const showVaultFilter = !hideVaultFilter && (vaults.length > 1 || !!vaultFilter);
  const showFolderMenu = folderFilterMenu && (folders.length > 0 || !!folderFilter);
  const showFolderChip = !folderFilterMenu && !!folderFilter;
  const chooseFolder = (folderId: string | undefined) => {
    onFolderFilterChange?.(folderId);
    setFolderMenuAnchor(null);
  };

  const tile = (item: ListedItem, group: 'favorite' | 'all') => {
    const vault = vaultsById.get(item.vaultId);
    const { type, title, username, password } = item.payload;
    const copyable = type === 'login' && !!password;
    return (
      <ItemTile
        key={`${group}-${item.id}`}
        title={title}
        subtitle={
          type === 'login' ? username : t(type === 'note' ? 'itemTypeNote' : 'itemTypeCard')
        }
        type={type}
        to={itemTo(item.id)}
        selected={item.id === selectedId}
        warning={item.isOlder ? t('itemOlder') : undefined}
        label={
          vault && vault.type !== 'Personal' ? (
            <VaultLabel name={vaultName(vault)} hue={vault.hue} />
          ) : undefined
        }
        actionsWidth={onFavoriteChange ? (copyable ? 12 : 6) : undefined}
        actions={
          (onFavoriteChange || copyable) && (
            <Stack direction="row" alignItems="center">
              {onFavoriteChange && (
                <FavoriteToggle
                  isFavorite={item.isFavorite}
                  onChange={(next) => onFavoriteChange(item, next)}
                  itemTitle={title}
                  edge={copyable ? undefined : 'end'}
                />
              )}
              {copyable && (
                <Tooltip title={t('copyPasswordFor', { title })}>
                  <IconButton
                    edge="end"
                    aria-label={t('copyPasswordFor', { title })}
                    onClick={() => copy(password)}
                  >
                    <ContentCopyRounded />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          )
        }
      />
    );
  };

  if (isLoading) {
    return (
      <List aria-busy="true" aria-label={t('itemsLoading')} disablePadding>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <ListItem key={row} sx={{ minHeight: 68, gap: 2 }}>
            <Skeleton variant="rounded" width={40} height={40} />
            <Box sx={{ flex: 1 }}>
              <Skeleton width="40%" />
              <Skeleton width="60%" />
            </Box>
          </ListItem>
        ))}
      </List>
    );
  }

  if (
    items.length === 0 &&
    damaged.length === 0 &&
    !vaultFilter &&
    !folderFilter &&
    !favoritesOnly
  ) {
    return (
      <Box sx={{ maxWidth: 640, mx: 'auto' }}>
        <EmptyState
          art={<Inventory2Rounded sx={{ fontSize: 56 }} />}
          title={t('itemsFirstTitle')}
          description={t('itemsFirstText')}
          actions={
            <>
              <Button variant="contained" component={Link} to={newItemTo}>
                {t('itemsAddFirst')}
              </Button>
              <Tooltip title={t('importLater')}>
                <span>
                  <Button variant="outlined" disabled>
                    {t('importLater')}
                  </Button>
                </span>
              </Tooltip>
            </>
          }
        />
        <Typography variant="subtitle2" component="h2" sx={{ mt: 2, px: 2 }}>
          {t('itemsShareTitle')}
        </Typography>
        <List>
          <ListItemButton component={Link} to="/families/new">
            <ListItemText primary={t('itemsShareFamily')} secondary={t('itemsShareFamilyText')} />
          </ListItemButton>
          <ListItemButton component={Link} to="/vaults/new">
            <ListItemText primary={t('itemsShareVault')} secondary={t('itemsShareVaultText')} />
          </ListItemButton>
        </List>
      </Box>
    );
  }

  return (
    <Stack spacing={1.5}>
      <TextField
        type="search"
        size="small"
        inputRef={searchRef}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={t('itemsSearchPlaceholder')}
        slotProps={{
          htmlInput: { 'aria-label': t('itemsSearchLabel') },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRounded aria-hidden="true" />
              </InputAdornment>
            ),
          },
        }}
      />

      {(showVaultFilter || showFolderMenu || showFolderChip || favoritesChip || folderActions) && (
        <Stack direction="row" alignItems="center" flexWrap="wrap" sx={{ gap: 1 }}>
          {showVaultFilter && (
            <>
              <Button
                variant="outlined"
                color="inherit"
                size="small"
                startIcon={<Inventory2Rounded />}
                endIcon={<ArrowDropDownRounded />}
                onClick={(event) => setMenuAnchor(event.currentTarget)}
                aria-haspopup="menu"
                aria-label={t('itemsVaultFilter', {
                  vault: vaultFilter ? vaultName(selectedVault) : t('itemsAllVaults'),
                })}
                sx={{ borderRadius: '16px', borderColor: 'tint.outline', textTransform: 'none' }}
              >
                {vaultFilter ? vaultName(selectedVault) : t('itemsAllVaults')}
              </Button>
              <Menu
                anchorEl={menuAnchor}
                open={!!menuAnchor}
                onClose={() => setMenuAnchor(null)}
                slotProps={{ list: { 'aria-label': t('itemsVaultFilterMenu') } }}
              >
                <MenuItem
                  selected={!vaultFilter}
                  onClick={() => {
                    onVaultFilterChange(undefined);
                    setMenuAnchor(null);
                  }}
                >
                  {t('itemsAllVaults')}
                </MenuItem>
                {vaults.map((vault) => (
                  <MenuItem
                    key={vault.id}
                    selected={vault.id === vaultFilter}
                    onClick={() => {
                      onVaultFilterChange(vault.id);
                      setMenuAnchor(null);
                    }}
                  >
                    <ListItemIcon>
                      <Box
                        aria-hidden="true"
                        data-hue={vault.hue}
                        sx={(theme) => ({
                          width: 12,
                          height: 12,
                          borderRadius: '4px',
                          bgcolor: theme.palette.hues[vault.hue],
                        })}
                      />
                    </ListItemIcon>
                    {vaultName(vault)}
                  </MenuItem>
                ))}
              </Menu>
            </>
          )}
          {showFolderMenu && (
            <>
              <Button
                variant="outlined"
                color="inherit"
                size="small"
                startIcon={<FolderOutlined />}
                endIcon={<ArrowDropDownRounded />}
                onClick={(event) => setFolderMenuAnchor(event.currentTarget)}
                aria-haspopup="menu"
                aria-label={t('itemsFolderFilter', { folder: selectedFolderLabel })}
                sx={{ borderRadius: '16px', borderColor: 'tint.outline', textTransform: 'none' }}
              >
                {selectedFolderLabel}
              </Button>
              <Menu
                anchorEl={folderMenuAnchor}
                open={!!folderMenuAnchor}
                onClose={() => setFolderMenuAnchor(null)}
                slotProps={{ list: { 'aria-label': t('itemsFolderFilterMenu') } }}
              >
                <MenuItem selected={!folderFilter} onClick={() => chooseFolder(undefined)}>
                  {t('itemsAllFolders')}
                </MenuItem>
                {folderOptions.map(({ folder, depth }) => (
                  <MenuItem
                    key={folder.id}
                    selected={folder.id === folderFilter}
                    onClick={() => chooseFolder(folder.id)}
                    sx={{ pl: 2 + depth * 2 }}
                  >
                    {folderName(folder)}
                  </MenuItem>
                ))}
              </Menu>
            </>
          )}
          {showFolderChip && (
            <Button
              variant="outlined"
              color="inherit"
              size="small"
              startIcon={<FolderOutlined />}
              endIcon={<CloseRounded />}
              onClick={() => onFolderFilterChange?.(undefined)}
              aria-label={t('itemsClearFolderFilter', { folder: selectedFolderLabel })}
              sx={{ borderRadius: '16px', borderColor: 'tint.outline', textTransform: 'none' }}
            >
              {selectedFolderLabel}
            </Button>
          )}
          {favoritesChip && (
            <Button
              variant={favoritesOnly ? 'contained' : 'outlined'}
              color={favoritesOnly ? 'primary' : 'inherit'}
              size="small"
              disableElevation
              startIcon={favoritesOnly ? <StarRounded /> : <StarBorderRounded />}
              onClick={() => onFavoritesOnlyChange?.(!favoritesOnly)}
              aria-pressed={favoritesOnly}
              sx={{ borderRadius: '16px', borderColor: 'tint.outline', textTransform: 'none' }}
            >
              {t('itemsFavorites')}
            </Button>
          )}
          {folderActions && <Box sx={{ ml: 'auto' }}>{folderActions}</Box>}
        </Stack>
      )}

      {matches.length === 0 && (searching || shownDamaged.length === 0) ? (
        <EmptyState
          art={
            favoritesOnly && !searching ? <StarBorderRounded sx={{ fontSize: 48 }} /> : undefined
          }
          title={
            searching
              ? t('itemsNoMatchTitle', { query: query.trim() })
              : favoritesOnly
                ? t('itemsFavoritesEmptyTitle')
                : folderFilter
                  ? t('itemsFolderEmptyTitle')
                  : t('itemsVaultEmptyTitle')
          }
          description={
            searching
              ? t('itemsNoMatchText')
              : favoritesOnly
                ? t('itemsFavoritesEmptyText')
                : undefined
          }
        />
      ) : (
        <List disablePadding aria-label={t('itemsListLabel')}>
          {favorites.length > 0 && (
            <ListSubheader disableSticky sx={{ bgcolor: 'transparent', lineHeight: '36px' }}>
              {t('itemsFavorites')}
            </ListSubheader>
          )}
          {favorites.map((item) => tile(item, 'favorite'))}
          {favorites.length > 0 && (
            <ListSubheader disableSticky sx={{ bgcolor: 'transparent', lineHeight: '36px' }}>
              {t('itemsAllItemsHeading')}
            </ListSubheader>
          )}
          {matches.map((item) => tile(item, 'all'))}
          {!searching &&
            shownDamaged.map(({ id }) => (
              <ListItem key={id} disablePadding>
                <ListItemButton
                  component={Link}
                  to={itemTo(id)}
                  selected={id === selectedId}
                  aria-current={id === selectedId ? 'page' : undefined}
                  sx={{ minHeight: 68 }}
                >
                  <ListItemIcon>
                    <ErrorOutlineRounded color="warning" />
                  </ListItemIcon>
                  <ListItemText
                    primary={t('itemDamagedTitle')}
                    secondary={t('itemDamagedText')}
                    slotProps={{ primary: { variant: 'subtitle1' } }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
        </List>
      )}

      {matches.length > 0 && (
        <Typography variant="caption" color="text.secondary" align="center">
          {t('itemsCount', { count: matches.length })} {t('itemsSearchIsLocal')}
        </Typography>
      )}

      <AppSnackbar
        open={!!result}
        severity={result === 'failed' ? 'error' : 'success'}
        onClose={dismiss}
      >
        {result === 'failed' ? t('copyFailed') : t('copiedClears', { seconds: clearSeconds })}
      </AppSnackbar>
    </Stack>
  );
};

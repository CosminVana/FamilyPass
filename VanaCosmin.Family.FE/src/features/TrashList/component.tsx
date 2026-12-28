import { DeleteForeverRounded, ErrorOutlineRounded, MoreVertRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  Menu,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '~/components/EmptyState';
import { ItemAvatar, type ItemType } from '~/components/ItemTile';
import { VaultLabel } from '~/components/VaultLabel';
import { useVaultMemberNames } from '~/hooks/useVaultMemberNames';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

import { daysLeft, deletedByWording, formatDay } from './common';

export interface TrashedListItem {
  id: string;
  vaultId: string;
  title: string;
  type: ItemType;
  damaged?: boolean;
  deletedAt: string;
  deletedByUserId?: string | null;
  purgeAt: string | null;
}

type Props = {
  items: TrashedListItem[];
  vaults: VaultSummary[];
  isLoading: boolean;
  currentUserId?: string;
  retentionDays: number;
  now: number;
  busyId?: string;
  onRestore: (item: TrashedListItem) => void;
  onDelete: (item: TrashedListItem) => void;
};

const SKELETON_ROWS = 3;

const DeletedBy = ({
  item,
  vault,
  currentUserId,
}: {
  item: TrashedListItem;
  vault?: VaultSummary;
  currentUserId?: string;
}) => {
  const { t } = useTranslation();
  const by = item.deletedByUserId;
  const someoneElse = !!by && by.toLowerCase() !== currentUserId?.toLowerCase();
  const { nameOf } = useVaultMemberNames(item.vaultId, {
    skip: !someoneElse || !vault || vault.type === 'Personal',
  });
  const wording = deletedByWording(by, currentUserId, nameOf);
  return (
    <>
      {t(wording.key, {
        name: 'name' in wording ? wording.name : undefined,
        date: formatDay(item.deletedAt),
      })}
    </>
  );
};

export const TrashList = ({
  items,
  vaults,
  isLoading,
  currentUserId,
  retentionDays,
  now,
  busyId,
  onRestore,
  onDelete,
}: Props) => {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<{ anchor: HTMLElement; item: TrashedListItem }>();
  const vaultsById = new Map(vaults.map((vault) => [vault.id, vault]));

  if (isLoading) {
    return (
      <List aria-busy="true" aria-label={t('trashLoading')} disablePadding>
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

  return (
    <Stack spacing={3}>
      <Alert severity="info">{t('trashInfo', { days: retentionDays })}</Alert>

      {items.length === 0 ? (
        <EmptyState title={t('trashEmptyTitle')} description={t('trashEmptyText')} />
      ) : (
        <Paper variant="outlined">
          <List disablePadding aria-label={t('trashListLabel')}>
            {items.map((item) => {
              const vault = vaultsById.get(item.vaultId);
              const canEdit = vault?.permission !== 'View';
              const busy = busyId === item.id;
              const left = item.purgeAt ? daysLeft(item.purgeAt, now) : undefined;

              return (
                <ListItem
                  key={item.id}
                  divider
                  sx={{ minHeight: 68, py: 1.25, gap: 2, '&:last-child': { borderBottom: 0 } }}
                >
                  {item.damaged ? (
                    <ListItemIcon sx={{ minWidth: 40 }}>
                      <ErrorOutlineRounded color="warning" />
                    </ListItemIcon>
                  ) : (
                    <ItemAvatar title={item.title} type={item.type} />
                  )}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" alignItems="center" gap={1} sx={{ minWidth: 0 }}>
                      <Typography variant="subtitle1" noWrap component="span">
                        {item.title}
                      </Typography>
                      {vault && vault.type !== 'Personal' && (
                        <VaultLabel name={vault.name ?? t('vaultUnnamed')} hue={vault.hue} />
                      )}
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      <DeletedBy item={item} vault={vault} currentUserId={currentUserId} />{' '}
                      {item.purgeAt && t('trashGoneOn', { date: formatDay(item.purgeAt) })}{' '}
                      {left !== undefined && t('trashDaysLeft', { count: left })}
                    </Typography>
                  </Box>
                  {canEdit && (
                    <Stack direction="row" alignItems="center" sx={{ flex: 'none' }}>
                      <Button
                        size="small"
                        disabled={busy}
                        aria-label={t('trashRestoreItem', { title: item.title })}
                        onClick={() => onRestore(item)}
                      >
                        {t('trashRestore')}
                      </Button>
                      <Tooltip title={t('trashMoreActions', { title: item.title })}>
                        <IconButton
                          edge="end"
                          disabled={busy}
                          aria-label={t('trashMoreActions', { title: item.title })}
                          aria-haspopup="menu"
                          onClick={(event) => setMenu({ anchor: event.currentTarget, item })}
                        >
                          <MoreVertRounded />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  )}
                </ListItem>
              );
            })}
          </List>
        </Paper>
      )}

      <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(undefined)}>
        <MenuItem
          onClick={() => {
            if (menu) onDelete(menu.item);
            setMenu(undefined);
          }}
          sx={{ color: 'error.main' }}
        >
          <ListItemIcon sx={{ color: 'inherit' }}>
            <DeleteForeverRounded />
          </ListItemIcon>
          {t('trashDeleteNow')}
        </MenuItem>
      </Menu>
    </Stack>
  );
};

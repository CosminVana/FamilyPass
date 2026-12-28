import { MoreVertRounded } from '@mui/icons-material';
import { Divider, IconButton, Menu, MenuItem, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import type { VaultSummary } from '~/hooks/useVaultSummaries';

type Props = {
  itemId: string;
  vault?: VaultSummary;
  onMoveToTrash?: () => void;
  isFavorite?: boolean;
  onFavoriteChange?: (isFavorite: boolean) => void;
};

export const ItemMenu = ({
  itemId,
  vault,
  onMoveToTrash,
  isFavorite = false,
  onFavoriteChange,
}: Props) => {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const canEdit = vault?.permission !== 'View';
  const canManage = vault?.permission === 'Manage';
  const close = () => setAnchor(null);

  return (
    <>
      <Tooltip title={t('itemMoreActions')}>
        <IconButton
          aria-label={t('itemMoreActions')}
          aria-haspopup="menu"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <MoreVertRounded />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close}>
        {canEdit && (
          <MenuItem component={Link} to={`/items/${itemId}/edit`} onClick={close}>
            {t('itemEdit')}
          </MenuItem>
        )}
        <MenuItem component={Link} to={`/items/${itemId}/history`} onClick={close}>
          {t('itemHistory')}
        </MenuItem>
        {onFavoriteChange && (
          <MenuItem
            onClick={() => {
              close();
              onFavoriteChange(!isFavorite);
            }}
          >
            {t(isFavorite ? 'favoriteRemove' : 'favoriteAdd')}
          </MenuItem>
        )}
        {canManage && (
          <MenuItem component={Link} to={`/items/${itemId}/share`} onClick={close}>
            {t(vault?.type === 'Personal' ? 'itemShare' : 'itemMoveToVault')}
          </MenuItem>
        )}
        <MenuItem component={Link} to={`/items/${itemId}/share?copy=1`} onClick={close}>
          {t('itemCopyToVault')}
        </MenuItem>
        {canEdit && onMoveToTrash && <Divider />}
        {canEdit && onMoveToTrash && (
          <MenuItem
            onClick={() => {
              close();
              onMoveToTrash();
            }}
            sx={{ color: 'error.main' }}
          >
            {t('itemMoveToTrash')}
          </MenuItem>
        )}
      </Menu>
    </>
  );
};

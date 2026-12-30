import {
  DeleteOutlineRounded,
  FolderOutlined,
  LockOpenRounded,
  LockRounded,
  StarBorderRounded,
} from '@mui/icons-material';
import {
  Avatar,
  Box,
  Button,
  ButtonBase,
  IconButton,
  Stack,
  type Theme,
  Tooltip,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation } from 'react-router';

import { BrandMark } from '~/components/BrandMark';
import { buildFolderTree, flattenFolderTree, useFolders } from '~/hooks/useFolders';
import { usePreferences } from '~/hooks/usePreferences';
import { useTrashCount, useVaultItemCounts, useVaultSummaries } from '~/hooks/useVaultSummaries';
import { lockAllTabs } from '~/security/otherTabs';
import { useAccountQuery, useFamiliesQuery } from '~/store';
import { NAV_DRAWER_WIDTH, NAV_RAIL_WIDTH } from '~/theme';

import { NAV_DESTINATIONS } from '../common';

const visuallyHiddenSx = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const;

const secondaryEntrySx = (theme: Theme) => ({
  justifyContent: 'flex-start',
  gap: 1.75,
  height: 40,
  mx: 1.5,
  px: 1.75,
  borderRadius: '20px',
  fontSize: 14,
  color: theme.palette.text.primary,
  '& svg': { color: theme.palette.text.secondary, fontSize: 20 },
  '&:hover': { bgcolor: 'rgba(77, 77, 77, .05)' },
  '&[aria-current="page"]': {
    bgcolor: theme.palette.tint.sky100,
    color: theme.palette.primary.dark,
    '& svg': { color: theme.palette.primary.dark },
  },
});

type Props = {
  variant: 'rail' | 'drawer';
};

export const SideNav = ({ variant }: Props) => {
  const { t } = useTranslation();
  const { data: account } = useAccountQuery();
  const { autoLockMinutes } = usePreferences();
  const { vaults } = useVaultSummaries();
  const itemCounts = useVaultItemCounts();
  const trashCount = useTrashCount();
  const { pathname, search } = useLocation();
  const isDrawer = variant === 'drawer';
  const onFamilies = pathname === '/families' || pathname.startsWith('/families/');
  const { data: families = [] } = useFamiliesQuery(undefined, { skip: !isDrawer || !onFamilies });

  const params = new URLSearchParams(search);
  const onItems =
    pathname === '/items' || (pathname.startsWith('/items/') && pathname !== '/items/trash');
  const openVaultId = onItems
    ? (params.get('vault') ?? (vaults.length === 1 ? vaults[0].id : undefined))
    : undefined;
  const openFolderId = params.get('folder');
  const favoritesOpen = onItems && params.get('filter') === 'favorites';
  const { folders } = useFolders(isDrawer && openVaultId ? [openVaultId] : []);
  const folderRows = flattenFolderTree(buildFolderTree(folders));

  return (
    <Box
      component="nav"
      aria-label={t('mainNavigation')}
      data-variant={variant}
      sx={(theme) => ({
        position: 'sticky',
        top: 0,
        flex: 'none',
        display: 'flex',
        flexDirection: 'column',
        width: isDrawer ? NAV_DRAWER_WIDTH : NAV_RAIL_WIDTH,
        height: '100dvh',
        py: isDrawer ? 2 : 1.5,
        overflowY: 'auto',
        bgcolor: theme.palette.background.paper,
        borderRight: `1px solid ${theme.palette.divider}`,
      })}
    >
      <Box
        component={Link}
        to="/items"
        aria-label={isDrawer ? undefined : t('appName')}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isDrawer ? 'flex-start' : 'center',
          gap: 1.25,
          px: isDrawer ? 3 : 0,
          pt: 0.5,
          pb: isDrawer ? 2.5 : 2,
          color: 'text.primary',
          textDecoration: 'none',
        }}
      >
        <BrandMark />
        {isDrawer && (
          <Typography component="span" sx={{ fontSize: '1.125rem', fontWeight: 700 }}>
            {t('appName')}
          </Typography>
        )}
      </Box>

      {NAV_DESTINATIONS.map(({ to, label, icon: Icon }) => (
        <ButtonBase
          key={to}
          component={NavLink}
          to={to}
          sx={(theme) =>
            isDrawer
              ? {
                  justifyContent: 'flex-start',
                  gap: 1.75,
                  height: 44,
                  mx: 1.5,
                  my: '1px',
                  px: 1.75,
                  borderRadius: '22px',
                  fontSize: 15,
                  fontWeight: 500,
                  color: theme.palette.text.primary,
                  '& svg': { color: theme.palette.text.secondary },
                  '&:hover': { bgcolor: 'rgba(77, 77, 77, .05)' },
                  '&[aria-current="page"]': {
                    bgcolor: theme.palette.tint.sky100,
                    color: theme.palette.primary.dark,
                    '& svg': { color: theme.palette.primary.dark },
                  },
                }
              : {
                  flexDirection: 'column',
                  gap: 0.5,
                  mx: 1,
                  my: '2px',
                  pt: 0.75,
                  pb: 1,
                  borderRadius: 1,
                  fontSize: 12,
                  fontWeight: 500,
                  color: theme.palette.text.secondary,
                  '& svg': { px: 2, py: 0.5, borderRadius: 2, boxSizing: 'content-box' },
                  '&:hover svg': { bgcolor: 'rgba(77, 77, 77, .06)' },
                  '&[aria-current="page"]': {
                    color: theme.palette.primary.dark,
                    '& svg': { bgcolor: theme.palette.tint.sky100 },
                  },
                }
          }
        >
          <Icon aria-hidden="true" />
          <span>{t(label)}</span>
        </ButtonBase>
      ))}

      {isDrawer && (
        <ButtonBase
          component={Link}
          to="/items?filter=favorites"
          aria-current={favoritesOpen ? 'page' : undefined}
          sx={secondaryEntrySx}
        >
          <StarBorderRounded aria-hidden="true" />
          <span>{t('navFavorites')}</span>
        </ButtonBase>
      )}

      {isDrawer && (
        <ButtonBase component={NavLink} to="/items/trash" sx={secondaryEntrySx}>
          <DeleteOutlineRounded aria-hidden="true" />
          <Box component="span" sx={{ flex: 1, textAlign: 'left' }}>
            {t('screenTrash')}
          </Box>
          {!!trashCount && (
            <Typography
              variant="caption"
              color="text.secondary"
              component="span"
              data-count="trash"
            >
              <span aria-hidden="true">{trashCount}</span>
              <Box component="span" sx={visuallyHiddenSx}>
                {t('trashCountLabel', { count: trashCount })}
              </Box>
            </Typography>
          )}
        </ButtonBase>
      )}

      {isDrawer && onFamilies && families.length > 0 && (
        <Box component="section" aria-labelledby="nav-families-heading" sx={{ mx: 1.5, mt: 2 }}>
          <Typography
            id="nav-families-heading"
            variant="overline"
            color="text.secondary"
            sx={{ px: 1.75, display: 'block' }}
          >
            {t('navFamiliesHeading')}
          </Typography>
          {families.map((family) => (
            <ButtonBase
              key={family.id}
              component={NavLink}
              to={`/families/${family.id}`}
              sx={(theme) => ({
                justifyContent: 'flex-start',
                width: '100%',
                height: 40,
                px: 1.75,
                borderRadius: '20px',
                fontSize: 14,
                color: theme.palette.text.primary,
                '&:hover': { bgcolor: 'rgba(77, 77, 77, .05)' },
                '&[aria-current="page"]': { bgcolor: theme.palette.tint.sky100 },
              })}
            >
              <Typography variant="body2" noWrap component="span">
                {family.name}
              </Typography>
            </ButtonBase>
          ))}
        </Box>
      )}

      {isDrawer && !onFamilies && vaults.length > 0 && (
        <Box component="section" aria-labelledby="nav-vaults-heading" sx={{ mx: 1.5, mt: 2 }}>
          <Typography
            id="nav-vaults-heading"
            variant="overline"
            color="text.secondary"
            sx={{ px: 1.75, display: 'block' }}
          >
            {t('navVaultsHeading')}
          </Typography>
          {vaults.map((vault) => {
            const open = vault.id === openVaultId;
            return (
              <Box key={vault.id}>
                <ButtonBase
                  component={Link}
                  to={`/items?vault=${vault.id}`}
                  aria-current={open && !openFolderId && !favoritesOpen ? 'true' : undefined}
                  sx={(theme) => ({
                    justifyContent: 'flex-start',
                    gap: 1.75,
                    width: '100%',
                    height: 40,
                    px: 1.75,
                    borderRadius: '20px',
                    fontSize: 14,
                    color: theme.palette.text.primary,
                    '&:hover': { bgcolor: 'rgba(77, 77, 77, .05)' },
                    '&[aria-current="true"]': { bgcolor: theme.palette.tint.sky100 },
                  })}
                >
                  <Box
                    aria-hidden="true"
                    data-hue={vault.hue}
                    sx={(theme) => ({
                      flex: 'none',
                      width: 12,
                      height: 12,
                      borderRadius: '4px',
                      bgcolor: theme.palette.hues[vault.hue],
                    })}
                  />
                  <Typography
                    variant="body2"
                    noWrap
                    component="span"
                    sx={{ flex: 1, textAlign: 'left' }}
                  >
                    {vault.name ?? t('vaultUnnamed')}
                  </Typography>
                  {itemCounts?.get(vault.id) !== undefined && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      component="span"
                      data-count={vault.id}
                      aria-hidden="true"
                    >
                      {itemCounts.get(vault.id)}
                    </Typography>
                  )}
                </ButtonBase>
                {open && folderRows.length > 0 && (
                  <Box
                    role="group"
                    aria-label={t('navFoldersOf', { vault: vault.name ?? t('vaultUnnamed') })}
                  >
                    {folderRows.map(({ folder, depth }) => (
                      <ButtonBase
                        key={folder.id}
                        component={Link}
                        to={`/items?vault=${vault.id}&folder=${folder.id}`}
                        aria-current={folder.id === openFolderId ? 'true' : undefined}
                        sx={(theme) => ({
                          justifyContent: 'flex-start',
                          gap: 1.25,
                          width: '100%',
                          height: 36,
                          pl: 4 + depth * 1.5,
                          pr: 1.75,
                          borderRadius: '18px',
                          fontSize: 14,
                          color: theme.palette.text.primary,
                          '& svg': { color: theme.palette.text.secondary, fontSize: 18 },
                          '&:hover': { bgcolor: 'rgba(77, 77, 77, .05)' },
                          '&[aria-current="true"]': {
                            bgcolor: theme.palette.tint.sky100,
                            color: theme.palette.primary.dark,
                            '& svg': { color: theme.palette.primary.dark },
                          },
                        })}
                      >
                        <FolderOutlined aria-hidden="true" />
                        <Typography variant="body2" noWrap component="span">
                          {folder.name ?? t('folderUnnamed')}
                        </Typography>
                      </ButtonBase>
                    ))}
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
      )}

      <Box sx={{ flex: 1 }} />

      {isDrawer ? (
        <Stack
          spacing={1.5}
          sx={(theme) => ({
            mt: 1.5,
            px: 2,
            pt: 1.5,
            pb: 0.5,
            borderTop: `1px solid ${theme.palette.tint.hairline}`,
          })}
        >
          <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ px: 0.5 }}>
            <LockOpenRounded
              aria-hidden="true"
              sx={{ fontSize: 16, color: 'success.main', mt: '1px' }}
            />
            <Typography variant="caption" color="text.secondary">
              {t('lockStatusUnlocked', { minutes: autoLockMinutes })}
            </Typography>
          </Stack>
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<LockRounded />}
            onClick={lockAllTabs}
            sx={{ borderRadius: '20px', height: 40, borderColor: 'tint.outline' }}
          >
            {t('lockNow')}
          </Button>
          {account && (
            <Box
              component={Link}
              to="/settings/account"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                p: 0.5,
                borderRadius: 1,
                color: 'text.primary',
                textDecoration: 'none',
                '&:hover': { bgcolor: 'rgba(77, 77, 77, .05)' },
              }}
            >
              <Avatar aria-hidden="true" sx={{ bgcolor: 'hues.deep', width: 40, height: 40 }}>
                {account.email.charAt(0).toLocaleUpperCase()}
              </Avatar>
              <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>
                {account.email}
              </Typography>
            </Box>
          )}
        </Stack>
      ) : (
        <Stack alignItems="center" sx={{ pt: 1, pb: 0.5 }}>
          <Tooltip title={t('lockNow')} placement="right">
            <IconButton
              aria-label={t('lockNow')}
              onClick={lockAllTabs}
              sx={{ width: 48, height: 48 }}
            >
              <LockRounded />
            </IconButton>
          </Tooltip>
        </Stack>
      )}
    </Box>
  );
};

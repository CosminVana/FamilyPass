import { ArrowBackRounded, LockRounded } from '@mui/icons-material';
import { AppBar, Box, Button, Fab, IconButton, Toolbar, Tooltip, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useNavLayout } from '~/hooks/useNavLayout';
import { lockAllTabs } from '~/security/otherTabs';

import { BOTTOM_NAV_HEIGHT } from '../common';
import { BottomNav } from './BottomNav/component';

export type PrimaryAction = {
  label: string;
  icon: ReactNode;
  to: string;
};

type Props = {
  title: string;
  backTo?: string;
  primaryAction?: PrimaryAction;
  actions?: ReactNode;
  children: ReactNode;
};

export const AppPage = ({ title, backTo, primaryAction, actions, children }: Props) => {
  const { t } = useTranslation();
  const layout = useNavLayout();
  const isXs = layout === 'bottom';
  const showBottomNav = isXs && !backTo;
  const showFab = isXs && !!primaryAction;

  return (
    <>
      <AppBar
        position="sticky"
        color="default"
        elevation={0}
        sx={(theme) => ({ borderBottom: `1px solid ${theme.palette.divider}` })}
      >
        <Toolbar
          sx={{
            gap: { xs: 0.5, sm: 1 },
            minHeight: { xs: 56, sm: 64 },
            pl: backTo ? { xs: 0.5, sm: 1.5, md: 2.5 } : { xs: 2, sm: 3, md: 4 },
            pr: { xs: 0.5, sm: 2, md: 3 },
          }}
        >
          {backTo && (
            <Tooltip title={t('back')}>
              <IconButton component={Link} to={backTo} aria-label={t('back')}>
                <ArrowBackRounded />
              </IconButton>
            </Tooltip>
          )}
          <Typography
            variant="h5"
            component="h1"
            noWrap
            sx={{
              flex: 1,
              minWidth: 0,
              ml: backTo ? 0.5 : 0,
              fontSize: backTo
                ? { xs: '1.125rem', md: '1.25rem' }
                : { xs: '1.25rem', md: '1.5rem' },
            }}
          >
            {title}
          </Typography>
          {actions}
          {primaryAction && !isXs && (
            <Button
              variant="contained"
              component={Link}
              to={primaryAction.to}
              startIcon={primaryAction.icon}
            >
              {primaryAction.label}
            </Button>
          )}
          <Tooltip title={t('lockNow')}>
            <IconButton aria-label={t('lockNow')} onClick={lockAllTabs}>
              <LockRounded />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Box
        component="main"
        sx={{
          flex: 1,
          px: { xs: 2, sm: 3, md: 4 },
          pt: { xs: 2, sm: 3, md: 4 },
          pb: showBottomNav
            ? `calc(${BOTTOM_NAV_HEIGHT + 24}px + env(safe-area-inset-bottom))`
            : { xs: 3, sm: 3, md: 4 },
        }}
      >
        {children}
      </Box>

      {showFab && (
        <Fab
          variant="extended"
          color="primary"
          component={Link}
          to={primaryAction.to}
          sx={(theme) => ({
            position: 'fixed',
            zIndex: theme.zIndex.speedDial,
            right: 16,
            bottom: showBottomNav
              ? `calc(${BOTTOM_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))`
              : 'calc(16px + env(safe-area-inset-bottom))',
            gap: 1,
            height: 56,
            borderRadius: '18px',
            px: 2.5,
          })}
        >
          {primaryAction.icon}
          {primaryAction.label}
        </Fab>
      )}

      {showBottomNav && <BottomNav />}
    </>
  );
};

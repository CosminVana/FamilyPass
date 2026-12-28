import { BottomNavigation, BottomNavigationAction } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { activeDestination, BOTTOM_NAV_HEIGHT, NAV_DESTINATIONS } from '../../common';

export const BottomNav = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const current = activeDestination(pathname) ?? false;

  return (
    <BottomNavigation
      component="nav"
      aria-label={t('mainNavigation')}
      showLabels
      value={current}
      sx={(theme) => ({
        position: 'fixed',
        zIndex: theme.zIndex.appBar,
        left: 0,
        right: 0,
        bottom: 0,
        height: `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))`,
        pb: 'env(safe-area-inset-bottom)',
        borderTop: `1px solid ${theme.palette.divider}`,
      })}
    >
      {NAV_DESTINATIONS.filter(({ inBottomNav }) => inBottomNav).map(
        ({ to, label, icon: Icon }) => (
          <BottomNavigationAction
            key={to}
            component={Link}
            to={to}
            value={to}
            label={t(label)}
            icon={<Icon />}
            aria-current={current === to ? 'page' : undefined}
            sx={(theme) => ({
              color: theme.palette.text.secondary,
              '& .MuiSvgIcon-root': {
                px: 2.25,
                py: '3px',
                borderRadius: 2,
                boxSizing: 'content-box',
              },
              '&.Mui-selected': { color: theme.palette.primary.dark },
              '&.Mui-selected .MuiSvgIcon-root': { bgcolor: theme.palette.tint.sky100 },
              '& .MuiBottomNavigationAction-label, & .MuiBottomNavigationAction-label.Mui-selected':
                {
                  fontSize: 12,
                  fontWeight: 500,
                },
            })}
          />
        ),
      )}
    </BottomNavigation>
  );
};

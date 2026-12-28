import type { SvgIconComponent } from '@mui/icons-material';
import {
  FamilyRestroomRounded,
  Inventory2Rounded,
  PasswordRounded,
  SettingsRounded,
  VpnKeyRounded,
} from '@mui/icons-material';

import { keyRing } from '~/crypto';

export const BOTTOM_NAV_HEIGHT = 64;

export type NavDestination = {
  to: string;
  label: string;
  icon: SvgIconComponent;
  inBottomNav: boolean;
};

export const NAV_DESTINATIONS: NavDestination[] = [
  { to: '/items', label: 'navItems', icon: VpnKeyRounded, inBottomNav: true },
  { to: '/vaults', label: 'navVaults', icon: Inventory2Rounded, inBottomNav: true },
  { to: '/families', label: 'navFamilies', icon: FamilyRestroomRounded, inBottomNav: true },
  { to: '/generator', label: 'navGenerator', icon: PasswordRounded, inBottomNav: false },
  { to: '/settings', label: 'navSettings', icon: SettingsRounded, inBottomNav: true },
];

export const activeDestination = (pathname: string) =>
  NAV_DESTINATIONS.find(({ to }) => pathname === to || pathname.startsWith(`${to}/`))?.to;

export const lockNow = () => keyRing.lock();

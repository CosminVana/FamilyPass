import { GppMaybeRounded } from '@mui/icons-material';
import { Box } from '@mui/material';

import type { Hue } from '~/theme';

import { VAULT_TILE_ICONS } from './icons';

type Props = {
  hue: Hue;
  icon: string;
  size?: 'md' | 'lg';
  blocked?: boolean;
};

export const VaultTile = ({ hue, icon, size = 'md', blocked = false }: Props) => {
  const Icon = blocked
    ? GppMaybeRounded
    : (VAULT_TILE_ICONS[icon as keyof typeof VAULT_TILE_ICONS] ?? VAULT_TILE_ICONS.people);
  const px = size === 'lg' ? 56 : 40;

  return (
    <Box
      aria-hidden="true"
      data-hue={blocked ? 'blocked' : hue}
      data-icon={blocked ? 'blocked' : icon}
      sx={(theme) => ({
        flex: 'none',
        width: px,
        height: px,
        borderRadius: size === 'lg' ? '16px' : '12px',
        display: 'grid',
        placeItems: 'center',
        color: blocked ? theme.palette.error.main : '#fff',
        bgcolor: blocked ? theme.palette.tint.error50 : theme.palette.hues[hue],
      })}
    >
      <Icon sx={{ fontSize: size === 'lg' ? 30 : 22 }} />
    </Box>
  );
};

import { Box } from '@mui/material';

import type { Hue } from '~/theme';

type Props = {
  name: string;
  hue: Hue;
};

export const VaultLabel = ({ name, hue }: Props) => (
  <Box
    component="span"
    title={name}
    sx={(theme) => ({
      display: 'inline-flex',
      alignItems: 'center',
      gap: '5px',
      height: 20,
      maxWidth: 180,
      px: '7px',
      pl: '5px',
      borderRadius: '6px',
      bgcolor: '#F1F1F1',
      color: theme.palette.text.secondary,
      fontSize: '0.72rem',
      fontWeight: 500,
      whiteSpace: 'nowrap',
    })}
  >
    <Box
      component="span"
      aria-hidden="true"
      data-hue={hue}
      sx={(theme) => ({
        flex: 'none',
        width: 9,
        height: 9,
        borderRadius: '3px',
        bgcolor: theme.palette.hues[hue],
      })}
    />
    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
      {name}
    </Box>
  </Box>
);

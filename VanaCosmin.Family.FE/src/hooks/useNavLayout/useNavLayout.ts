import { useMediaQuery, useTheme } from '@mui/material';

export type NavLayout = 'bottom' | 'rail' | 'drawer';

export const useNavLayout = (): NavLayout => {
  const theme = useTheme();
  const isMdUp = useMediaQuery(theme.breakpoints.up('md'));
  const isSmUp = useMediaQuery(theme.breakpoints.up('sm'));

  if (isMdUp) return 'drawer';
  return isSmUp ? 'rail' : 'bottom';
};

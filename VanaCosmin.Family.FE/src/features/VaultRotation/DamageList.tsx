import { Box, Link as MuiLink } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import type { VaultDamage } from './damage';
import { damageLines } from './damageLines';

export const DamageList = ({ damage }: { damage: VaultDamage }) => {
  const { t } = useTranslation();
  return (
    <Box component="ul" sx={{ m: 0, mt: 1, pl: 3 }}>
      {damageLines(damage).map(({ id, what, fix, to, title, count }) => (
        <li key={id}>
          <MuiLink component={Link} to={to} color="inherit">
            {t(what, { title, count })}
          </MuiLink>
          {'. '}
          {t(fix)}
        </li>
      ))}
    </Box>
  );
};

import { Link, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { LICENSES_PATH } from '~/licenses/licensesPage';

export const LegalLinks = () => {
  const { t } = useTranslation();
  return (
    <Stack direction="row" spacing={3} justifyContent="center">
      {[
        { to: '/privacy', title: 'privacyPolicy' },
        { to: '/terms', title: 'termsOfUse' },
        { to: LICENSES_PATH, title: 'licenses' },
      ].map(({ to, title }) => (
        <Link
          key={to}
          component={RouterLink}
          to={to}
          target="_blank"
          rel="noopener"
          variant="body2"
          color="text.secondary"
        >
          {t(title)}
        </Link>
      ))}
    </Stack>
  );
};

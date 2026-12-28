import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { usePlannedInvites } from '~/hooks/useFamilies';

export const PlannedInvitesNotice = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const count = usePlannedInvites().length;
  if (count === 0 || pathname === '/vaults') return null;

  return (
    <Alert
      severity="info"
      square
      action={
        <Button color="inherit" size="small" component={Link} to="/vaults">
          {t('plannedInvitesReview')}
        </Button>
      }
    >
      {t('plannedInvitesNotice', { count })}
    </Alert>
  );
};

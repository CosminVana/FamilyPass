import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router';

import { AppPage } from '~/features/AppShell';
import { PersonLoadState, usePerson, VerifyFingerprint } from '~/features/Contacts';
import { useReturnToOr } from '~/hooks/useReturnTo';

export const VerifyKey = () => {
  const { t } = useTranslation();
  const { userId = '' } = useParams();
  const backTo = useReturnToOr('/vaults');
  const { load, retry, setPerson } = usePerson(userId);

  if (load.status === 'found' && load.person.isSelf)
    return <Navigate replace to="/settings/keys" />;

  return (
    <AppPage title={t('screenVerifyKey')} backTo={backTo}>
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>
        {load.status === 'found' ? (
          <VerifyFingerprint person={load.person} onChange={setPerson} doneTo={backTo} />
        ) : (
          <PersonLoadState load={load} onRetry={retry} />
        )}
      </Box>
    </AppPage>
  );
};

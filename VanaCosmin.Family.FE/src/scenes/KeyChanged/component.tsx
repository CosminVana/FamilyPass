import { Alert, Box, Button, Stack } from '@mui/material';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router';

import { AppPage } from '~/features/AppShell';
import { KeyChangedWarning, PersonLoadState, personName, usePerson } from '~/features/Contacts';
import { contactsStore } from '~/hooks/useContacts';
import { useReturnToOr } from '~/hooks/useReturnTo';

const verifyPath = (userId: string, returnTo: string) =>
  `/people/${encodeURIComponent(userId)}/verify?${new URLSearchParams({ returnTo }).toString()}`;

export const KeyChanged = () => {
  const { t } = useTranslation();
  const { userId = '' } = useParams();
  const backTo = useReturnToOr('/vaults');
  const { load, retry } = usePerson(userId);

  useEffect(() => {
    try {
      contactsStore.takeKeyChangedNotice(userId);
    } catch {}
  }, [userId]);

  if (load.status === 'found' && load.person.isSelf)
    return <Navigate replace to="/settings/keys" />;

  return (
    <AppPage title={t('screenKeyChanged')} backTo={backTo}>
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>
        {load.status !== 'found' ? (
          <PersonLoadState load={load} onRetry={retry} />
        ) : load.person.state === 'changed' ? (
          <KeyChangedWarning
            person={load.person}
            compareTo={verifyPath(load.person.userId, backTo)}
            notNowTo={backTo}
          />
        ) : (
          <Stack gap={2}>
            <Alert severity="info">
              {t('keyChangedNotChanged', { name: personName(load.person, t('personUnknown')) })}
            </Alert>
            <Stack direction="row" justifyContent="flex-end" gap={1.5}>
              <Button component={Link} to={verifyPath(load.person.userId, backTo)}>
                {t('keyChangedCompare')}
              </Button>
              <Button variant="contained" component={Link} to={backTo}>
                {t('verifyKeyDone')}
              </Button>
            </Stack>
          </Stack>
        )}
      </Box>
    </AppPage>
  );
};

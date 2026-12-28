import { FingerprintRounded } from '@mui/icons-material';
import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { personName, usePerson } from '~/features/Contacts';
import { canShareWith, type ResolvedPerson } from '~/hooks/useContacts';
import {
  type PlannedInviteGroup,
  type PlannedInvitesResult,
  sendPlannedInvites,
  usePlannedInvites,
} from '~/hooks/useFamilies';
import { useAppDispatch } from '~/store';

const verifyPath = (userId: string) =>
  `/people/${encodeURIComponent(userId)}/verify?${new URLSearchParams({ returnTo: '/vaults' }).toString()}`;

export const PlannedInvites = () => {
  const { t } = useTranslation();
  const groups = usePlannedInvites();
  if (groups.length === 0) return null;

  return (
    <Box component="section" aria-labelledby="vaults-planned">
      <Typography
        id="vaults-planned"
        component="h2"
        variant="subtitle2"
        color="text.secondary"
        sx={{ mb: 1, px: 0.5 }}
      >
        {t('plannedInvitesHeading')}
      </Typography>
      <Stack gap={1.5}>
        {groups.map((group) => (
          <PlannedInviteCard key={group.userId} group={group} />
        ))}
      </Stack>
    </Box>
  );
};

const PlannedInviteCard = ({ group }: { group: PlannedInviteGroup }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { load, retry } = usePerson(group.userId);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<PlannedInvitesResult, 'done'> | 'failed'>();

  if (load.status === 'loading' || load.status === 'notFound') return null;
  if (load.status !== 'found')
    return (
      <Alert
        severity="warning"
        action={
          <Button color="inherit" size="small" onClick={retry}>
            {t('tryAgain')}
          </Button>
        }
      >
        {t('plannedInvitesKeysFailed')}
      </Alert>
    );

  const { person } = load;
  const name = personName(person, t('personUnknown'));
  const who = person.email && person.email !== name ? `${name} (${person.email})` : name;
  const allowed = canShareWith(person.state) && problem !== 'blocked';

  const confirm = async (confirmed: ResolvedPerson) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await dispatch(sendPlannedInvites(confirmed, group.invites));
      if (result !== 'done') setProblem(result);
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack gap={2}>
        <Typography>{t('plannedInvitesQuestion', { who })}</Typography>
        <Box component="ul" sx={{ m: 0, pl: 3 }}>
          {group.invites.map(({ vault, permission }) => (
            <li key={vault.id}>
              {t('plannedInvitesVault', {
                vault: vault.name ?? t('vaultUnnamed'),
                permission: t(`permission${permission}`),
              })}
            </li>
          ))}
        </Box>
        {allowed ? (
          <Typography variant="body2" color="text.secondary">
            {t('plannedInvitesHint')}
          </Typography>
        ) : (
          <Alert severity="warning">{t('familyAddToVaultsBlocked')}</Alert>
        )}
        {(problem === 'partly' || problem === 'failed') && (
          <Alert severity="error">{t('plannedInvitesFailed')}</Alert>
        )}
        <Stack direction={{ xs: 'column-reverse', sm: 'row' }} justifyContent="flex-end" gap={1.5}>
          {person.state !== 'verifiedMatch' && (
            <Button
              variant="outlined"
              component={Link}
              to={verifyPath(person.userId)}
              startIcon={<FingerprintRounded />}
            >
              {t('grantCompare')}
            </Button>
          )}
          {allowed && (
            <Button variant="contained" disabled={busy} onClick={() => void confirm(person)}>
              {t('plannedInvitesConfirm')}
            </Button>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
};

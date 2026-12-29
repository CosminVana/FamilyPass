import { FingerprintRounded } from '@mui/icons-material';
import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { CompareDialog, personName, usePerson } from '~/features/Contacts';
import { isCompared, type ResolvedPerson } from '~/hooks/useContacts';
import {
  dismissInvitationPlans,
  invitesFor,
  type PlannedInviteGroup,
  type PlannedInvitesResult,
  sendPlannedInvites,
  usePlannedInvites,
} from '~/hooks/useFamilies';
import { useAppDispatch } from '~/store';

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
  const { load, retry, setPerson } = usePerson(group.userId);
  const [comparing, setComparing] = useState(false);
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
  const invites = invitesFor(group.invites, person.email);
  const chooseAgain = group.unconfirmed.length > 0 || invites.length < group.invites.length;
  const compared = isCompared(person.state);
  const blocked =
    person.state === 'changed' || person.state === 'rejected' || problem === 'blocked';

  const confirm = async (confirmed: ResolvedPerson) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await dispatch(sendPlannedInvites(confirmed, invites));
      if (result !== 'done') setProblem(result);
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    setBusy(true);
    try {
      await dispatch(
        dismissInvitationPlans(
          group.unconfirmed.map((plan) => plan.invitationId),
          person.email ?? '',
        ),
      );
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  const chooseAgainNote = chooseAgain && (
    <Alert severity="warning">
      <Typography variant="body2">{t('plannedInvitesChooseAgain', { who })}</Typography>
      <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 1 }}>
        {[...new Set(group.unconfirmed.map((plan) => plan.familyId))].map((familyId) => (
          <Button key={familyId} size="small" component={Link} to={`/families/${familyId}/members`}>
            {t('plannedInvitesChooseVaults')}
          </Button>
        ))}
        {group.unconfirmed.length > 0 && (
          <Button size="small" color="inherit" disabled={busy} onClick={() => void dismiss()}>
            {t('plannedInvitesDismiss')}
          </Button>
        )}
      </Stack>
    </Alert>
  );

  if (invites.length === 0) return chooseAgainNote || null;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack gap={2}>
        <Typography>{t('plannedInvitesQuestion', { who })}</Typography>
        <Box component="ul" sx={{ m: 0, pl: 3 }}>
          {invites.map(({ vault, permission }) => (
            <li key={vault.id}>
              {t('plannedInvitesVault', {
                vault: vault.name ?? t('vaultUnnamed'),
                permission: t(`permission${permission}`),
              })}
            </li>
          ))}
        </Box>
        {blocked ? (
          <Alert severity="warning">{t('familyAddToVaultsBlocked')}</Alert>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t(compared ? 'plannedInvitesHint' : 'plannedInvitesCompareFirst')}
          </Typography>
        )}
        {chooseAgainNote}
        {(problem === 'partly' || problem === 'failed') && (
          <Alert severity="error">{t('plannedInvitesFailed')}</Alert>
        )}
        <Stack direction={{ xs: 'column-reverse', sm: 'row' }} justifyContent="flex-end" gap={1.5}>
          {(!compared || blocked) && (
            <Button
              variant="contained"
              onClick={() => setComparing(true)}
              startIcon={<FingerprintRounded />}
            >
              {t('grantCompare')}
            </Button>
          )}
          {compared && !blocked && (
            <Button variant="contained" disabled={busy} onClick={() => void confirm(person)}>
              {t('plannedInvitesConfirm')}
            </Button>
          )}
        </Stack>
      </Stack>
      {comparing && (
        <CompareDialog
          person={person}
          onClose={(next) => {
            setComparing(false);
            setProblem(undefined);
            setPerson(next);
          }}
        />
      )}
    </Paper>
  );
};

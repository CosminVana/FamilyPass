import { AddRounded, FamilyRestroomRounded, MailOutlineRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Card,
  Chip,
  List,
  ListItem,
  ListItemText,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { EmptyState } from '~/components/EmptyState';
import { VaultTile } from '~/components/VaultTile';
import { AppPage } from '~/features/AppShell';
import { answerProblem, type FamilyCard, familyCards } from '~/hooks/useFamilies';
import { useVaultItemCounts, useVaultSummaries } from '~/hooks/useVaultSummaries';
import {
  commandErrors,
  type ReceivedFamilyInvitationResponse,
  useAnswerFamilyInvitationMutation,
  useFamiliesQuery,
  useMyFamilyInvitationsQuery,
} from '~/store';

const noticeKey = (state: unknown) =>
  state && typeof state === 'object' && 'notice' in state && typeof state.notice === 'string'
    ? state.notice
    : undefined;

const CARD_GRID = {
  display: 'grid',
  gap: 2,
  gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' },
};

export const Families = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const { data: families, isLoading, isError, refetch } = useFamiliesQuery();
  const { data: invitations = [] } = useMyFamilyInvitationsQuery();
  const [answer] = useAnswerFamilyInvitationMutation();
  const [answering, setAnswering] = useState<string>();
  const [answerError, setAnswerError] = useState<string>();
  const [notice, setNotice] = useState(() => noticeKey(location.state as unknown));

  const respond = async (invitation: ReceivedFamilyInvitationResponse, accept: boolean) => {
    setAnswering(invitation.id);
    setAnswerError(undefined);
    try {
      await answer({ invitationId: invitation.id, accept }).unwrap();
      setNotice(accept ? 'familyJoined' : 'familyInvitationDeclined');
    } catch (error) {
      const problem = answerProblem(commandErrors(error));
      setAnswerError(
        problem === 'unconfirmed'
          ? 'familyInvitationUnconfirmed'
          : problem === 'member'
            ? 'familyInvitationAlreadyMember'
            : problem
              ? 'familyInvitationGoneShort'
              : 'familyInvitationAnswerFailed',
      );
    } finally {
      setAnswering(undefined);
    }
  };

  const invitationRow = (invitation: ReceivedFamilyInvitationResponse) => (
    <ListItem
      key={invitation.id}
      data-family-invitation={invitation.id}
      sx={{ minHeight: 68, gap: 2, flexWrap: 'wrap' }}
    >
      <MailOutlineRounded aria-hidden="true" color="action" />
      <ListItemText
        primary={t('familyInvitationRowTitle', {
          name: invitation.invitedByName ?? t('invitationSomeone'),
          family: invitation.familyName,
        })}
        secondary={t('familyInvitationRowText', { role: t(`familyRole${invitation.role}`) })}
      />
      <Stack direction="row" gap={1} sx={{ flex: 'none' }}>
        <Button
          size="small"
          disabled={answering === invitation.id}
          onClick={() => void respond(invitation, false)}
        >
          {t('invitationDecline')}
        </Button>
        <Button
          size="small"
          variant="contained"
          disabled={answering === invitation.id}
          onClick={() => void respond(invitation, true)}
        >
          {t('familyInvitationJoin')}
        </Button>
      </Stack>
    </ListItem>
  );
  const { vaults } = useVaultSummaries();
  const counts = useVaultItemCounts();
  const cards = familyCards(families ?? [], vaults, counts);

  const card = ({ family, vaultCount, itemCount }: FamilyCard) => (
    <Card key={family.id} variant="outlined" data-family={family.id}>
      <ButtonBase
        component={Link}
        to={`/families/${family.id}`}
        sx={{ display: 'block', width: '100%', textAlign: 'left', p: 2.5 }}
      >
        <Stack direction="row" alignItems="center" gap={2}>
          <VaultTile hue="green" icon="home" />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h2" variant="h6" noWrap>
              {family.name}
            </Typography>
            <Chip size="small" label={t(`familyRole${family.myRole}`)} sx={{ mt: 0.5 }} />
          </Box>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          {[
            t('familyMemberCount', { count: family.memberCount }),
            t('familyVaultCount', { count: vaultCount }),
            ...(itemCount !== undefined ? [t('vaultRowItems', { count: itemCount })] : []),
          ].join(' · ')}
        </Typography>
      </ButtonBase>
    </Card>
  );

  return (
    <AppPage
      title={t('screenFamilies')}
      primaryAction={{ label: t('familyCreate'), icon: <AddRounded />, to: '/families/new' }}
    >
      <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
        {invitations.length > 0 && (
          <Box component="section" aria-labelledby="families-invitations" sx={{ mb: 3 }}>
            <Typography
              id="families-invitations"
              component="h2"
              variant="subtitle2"
              color="text.secondary"
              sx={{ mb: 1, px: 0.5 }}
            >
              {t('familiesInvitations')}
            </Typography>
            {answerError && (
              <Alert severity="error" sx={{ mb: 1 }}>
                {t(answerError)}
              </Alert>
            )}
            <Paper variant="outlined">
              <List disablePadding aria-labelledby="families-invitations">
                {invitations.map(invitationRow)}
              </List>
            </Paper>
          </Box>
        )}
        {isError ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => void refetch()}>
                {t('tryAgain')}
              </Button>
            }
          >
            {t('familiesLoadFailed')}
          </Alert>
        ) : isLoading ? (
          <Box sx={CARD_GRID} aria-busy="true" aria-label={t('familiesLoading')}>
            <Skeleton variant="rounded" height={140} />
            <Skeleton variant="rounded" height={140} />
          </Box>
        ) : cards.length === 0 ? (
          <EmptyState
            art={<FamilyRestroomRounded sx={{ fontSize: 64 }} />}
            title={t('familiesEmptyTitle')}
            description={t('familiesEmptyText')}
            actions={
              <Button variant="contained" component={Link} to="/families/new">
                {t('familyCreate')}
              </Button>
            }
          />
        ) : (
          <Box sx={CARD_GRID}>
            {cards.map(card)}
            <ButtonBase
              component={Link}
              to="/families/new"
              sx={(theme) => ({
                display: { xs: 'none', xl: 'flex' },
                minHeight: 140,
                gap: 1,
                border: `2px dashed ${theme.palette.divider}`,
                borderRadius: 1,
                color: 'text.secondary',
              })}
            >
              <AddRounded aria-hidden="true" />
              {t('familyCreateCard')}
            </ButtonBase>
          </Box>
        )}
      </Box>
      <AppSnackbar open={!!notice} severity="success" onClose={() => setNotice(undefined)}>
        {notice && t(notice)}
      </AppSnackbar>
    </AppPage>
  );
};

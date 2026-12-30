import { AddRounded, MailOutlineRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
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
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { PlannedInvites } from '~/features/PlannedInvites';
import { VaultRow } from '~/features/VaultRow';
import { groupFamilyVaults } from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { type MemberActionResult, useVaultMemberActions } from '~/hooks/useVaultMembers';
import {
  useVaultItemCounts,
  useVaultSummaries,
  type VaultSummary,
} from '~/hooks/useVaultSummaries';
import { useFamiliesQuery, useVaultsQuery, type VaultResponse } from '~/store';

const noticeKey = (state: unknown) =>
  state && typeof state === 'object' && 'notice' in state && typeof state.notice === 'string'
    ? state.notice
    : undefined;

const ANSWER_RESULT: Record<MemberActionResult, string | undefined> = {
  done: undefined,
  locked: 'vaultActionLocked',
  forbidden: 'invitationGone',
  conflict: 'invitationGone',
  invalid: 'invitationGone',
  tooMany: 'vaultActionTooMany',
  failed: 'vaultActionFailed',
};

const byName = (unnamed: string) => (a: VaultSummary, b: VaultSummary) =>
  (a.name ?? unnamed).localeCompare(b.name ?? unnamed, undefined, { sensitivity: 'base' });

export const Vaults = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const { vaults, blocked, invitations, isLoading, isError } = useVaultSummaries();
  const { accept, decline } = useVaultMemberActions();
  const [answering, setAnswering] = useState<string>();
  const [answerError, setAnswerError] = useState<string>();
  const { refetch } = useVaultsQuery();
  const counts = useVaultItemCounts();
  const unlocked = useKeyRingUnlocked();
  const currentUser = unlocked ? keyRing.userId : undefined;
  const [notice, setNotice] = useState(() => noticeKey(location.state as unknown));

  const unnamed = t('vaultUnnamed');
  const all = [...vaults, ...blocked].toSorted(byName(unnamed));
  const personal = all.filter((vault) => vault.type === 'Personal');
  const shared = all.filter((vault) => vault.type === 'Shared');
  const { data: families = [] } = useFamiliesQuery();
  const familyGroups = groupFamilyVaults(all, families);

  const row = (vault: VaultSummary) => (
    <VaultRow
      key={vault.id}
      vault={vault}
      itemCount={counts?.get(vault.id)}
      currentUserId={currentUser}
    />
  );

  const answer = async (vault: VaultResponse, action: 'accept' | 'decline') => {
    setAnswering(vault.id);
    setAnswerError(undefined);
    const result = await (action === 'accept' ? accept(vault.id) : decline(vault.id));
    setAnswering(undefined);
    setAnswerError(ANSWER_RESULT[result]);
  };

  const invitationRow = (vault: VaultResponse) => {
    const from = vault.membership.invitedByName ?? vault.ownerName ?? t('invitationSomeone');
    const waiting = vault.membership.status === 'PendingKey';
    return (
      <ListItem
        key={vault.id}
        data-invitation={vault.id}
        sx={{ minHeight: 68, gap: 2, flexWrap: 'wrap' }}
      >
        <MailOutlineRounded aria-hidden="true" color="action" />
        <ListItemText
          primary={
            waiting
              ? t('invitationWaitingTitle', { name: from })
              : t('invitationTitle', { name: from })
          }
          secondary={t(waiting ? 'invitationWaitingText' : 'invitationText', {
            permission: t(`permission${vault.membership.permission}`),
          })}
        />
        {waiting ? (
          <Chip size="small" label={t('vaultMemberPendingKey')} />
        ) : (
          <Stack direction="row" gap={1} sx={{ flex: 'none' }}>
            <Button
              size="small"
              disabled={answering === vault.id}
              onClick={() => void answer(vault, 'decline')}
            >
              {t('invitationDecline')}
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={answering === vault.id}
              onClick={() => void answer(vault, 'accept')}
            >
              {t('invitationAccept')}
            </Button>
          </Stack>
        )}
      </ListItem>
    );
  };

  const section = (
    id: string,
    title: string,
    list: VaultSummary[],
    empty?: string,
    familyId?: string | null,
  ) => (
    <Box component="section" aria-labelledby={id} key={id}>
      <Stack direction="row" alignItems="baseline" gap={1} sx={{ mb: 1, px: 0.5 }}>
        <Typography id={id} component="h2" variant="subtitle2" color="text.secondary">
          {title}
        </Typography>
        {familyId && (
          <Typography
            component={Link}
            to={`/families/${familyId}`}
            variant="body2"
            sx={{ ml: 'auto' }}
          >
            {t('vaultsFamilyPage')}
          </Typography>
        )}
      </Stack>
      <Paper variant="outlined">
        {list.length > 0 ? (
          <List disablePadding aria-labelledby={id}>
            {list.map(row)}
          </List>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
            {empty} <Link to="/vaults/new">{t('vaultCreateFirst')}</Link>
          </Typography>
        )}
      </Paper>
    </Box>
  );

  return (
    <AppPage
      title={t('screenVaults')}
      primaryAction={{ label: t('screenNewVault'), icon: <AddRounded />, to: '/vaults/new' }}
    >
      <Box sx={{ maxWidth: 900, mx: 'auto' }}>
        {isError ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => void refetch()}>
                {t('tryAgain')}
              </Button>
            }
          >
            {t('vaultsLoadFailed')}
          </Alert>
        ) : isLoading ? (
          <Box aria-busy="true" aria-label={t('vaultsLoading')}>
            <Skeleton height={68} />
            <Skeleton height={68} />
            <Skeleton height={68} />
          </Box>
        ) : (
          <Stack spacing={3}>
            <PlannedInvites />
            {invitations.length > 0 && (
              <Box component="section" aria-labelledby="vaults-invitations">
                <Typography
                  id="vaults-invitations"
                  component="h2"
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{ mb: 1, px: 0.5 }}
                >
                  {t('vaultsInvitations')}
                </Typography>
                {answerError && (
                  <Alert severity="error" sx={{ mb: 1 }}>
                    {t(answerError)}
                  </Alert>
                )}
                <Paper variant="outlined">
                  <List disablePadding aria-labelledby="vaults-invitations">
                    {invitations.map(invitationRow)}
                  </List>
                </Paper>
              </Box>
            )}
            {personal.length > 0 && section('vaults-personal', t('vaultsPersonal'), personal)}
            {section('vaults-shared', t('vaultsShared'), shared, t('vaultsSharedEmpty'))}
            {familyGroups.map((group, index) =>
              section(
                `vaults-family-${index}`,
                group.name ?? t('vaultsFamily'),
                group.vaults,
                undefined,
                group.familyId,
              ),
            )}
            <Typography variant="caption" color="text.secondary" component="p">
              {t('vaultsAudienceHint')}
            </Typography>
          </Stack>
        )}
      </Box>
      <AppSnackbar open={!!notice} severity="success" onClose={() => setNotice(undefined)}>
        {notice && t(notice)}
      </AppSnackbar>
    </AppPage>
  );
};

import { AddRounded, PersonAddAlt1Rounded } from '@mui/icons-material';
import { Alert, Box, Button, List, Paper, Skeleton, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { EmptyState } from '~/components/EmptyState';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { FamilyHeader } from '~/features/FamilyHeader';
import { VaultRow } from '~/features/VaultRow';
import { canCreateFamilyVault, vaultsOfFamily } from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultItemCounts, useVaultSummaries } from '~/hooks/useVaultSummaries';
import { useFamilyQuery } from '~/store';

const SUCCESS_NOTICES = new Set(['familyCreated', 'familyInviteSent', 'familyJoined']);

const noticeKey = (state: unknown) =>
  state && typeof state === 'object' && 'notice' in state && typeof state.notice === 'string'
    ? state.notice
    : undefined;

const isNotFound = (error: unknown) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === 404;

export const Family = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const { familyId = '' } = useParams();
  const { data: family, error, isLoading, refetch } = useFamilyQuery(familyId);
  const { vaults, blocked } = useVaultSummaries();
  const counts = useVaultItemCounts();
  const unlocked = useKeyRingUnlocked();
  const [notice, setNotice] = useState(() => noticeKey(location.state as unknown));

  const unnamed = t('vaultUnnamed');
  const own = vaultsOfFamily([...vaults, ...blocked], familyId).toSorted((a, b) =>
    (a.name ?? unnamed).localeCompare(b.name ?? unnamed, undefined, { sensitivity: 'base' }),
  );
  const waiting = own.filter(
    (vault) => vault.rotationPending && vault.permission === 'Manage' && !vault.problem,
  );

  const body = () => {
    if (isLoading)
      return (
        <Box aria-busy="true" aria-label={t('familyLoading')}>
          <Skeleton height={72} />
          <Skeleton height={68} />
        </Box>
      );
    if (isNotFound(error) || (!family && !error))
      return <Alert severity="warning">{t('familyNotFound')}</Alert>;
    if (!family)
      return (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>
              {t('tryAgain')}
            </Button>
          }
        >
          {t('familyLoadFailed')}
        </Alert>
      );
    return (
      <Stack spacing={3}>
        <FamilyHeader family={family} tab="vaults" />

        {waiting.map((vault) => (
          <Alert
            key={vault.id}
            severity="warning"
            action={
              <Button color="inherit" size="small" component={Link} to={`/vaults/${vault.id}`}>
                {t('familyFinishRotation')}
              </Button>
            }
          >
            {t('familyRotationPending', { name: vault.name ?? unnamed })}
          </Alert>
        ))}

        {canCreateFamilyVault(family.myRole) && (
          <Stack direction="row" justifyContent="flex-end">
            <Button
              variant="outlined"
              startIcon={<AddRounded />}
              component={Link}
              to={`/vaults/new?family=${encodeURIComponent(family.id)}`}
            >
              {t('familyNewVault')}
            </Button>
          </Stack>
        )}

        <Paper variant="outlined">
          {own.length > 0 ? (
            <List disablePadding aria-label={t('familyVaultsList')}>
              {own.map((vault) => (
                <VaultRow
                  key={vault.id}
                  vault={vault}
                  itemCount={counts?.get(vault.id)}
                  currentUserId={unlocked ? keyRing.userId : undefined}
                />
              ))}
            </List>
          ) : (
            <EmptyState
              headingLevel="h3"
              title={t('familyVaultsEmptyTitle')}
              description={t('familyVaultsEmptyText')}
            />
          )}
        </Paper>
        <Typography variant="caption" color="text.secondary" component="p">
          {t('familyVaultsHint')}
        </Typography>
      </Stack>
    );
  };

  return (
    <AppPage
      title={family?.name ?? t('screenFamily')}
      backTo="/families"
      primaryAction={
        family && family.myRole !== 'Member'
          ? {
              label: t('familyInvitePeople'),
              icon: <PersonAddAlt1Rounded />,
              to: `/families/${family.id}/invite`,
            }
          : undefined
      }
    >
      <Box sx={{ maxWidth: 900, mx: 'auto' }}>{body()}</Box>
      <AppSnackbar
        open={!!notice}
        severity={notice && SUCCESS_NOTICES.has(notice) ? 'success' : 'warning'}
        onClose={() => setNotice(undefined)}
      >
        {notice && t(notice)}
      </AppSnackbar>
    </AppPage>
  );
};

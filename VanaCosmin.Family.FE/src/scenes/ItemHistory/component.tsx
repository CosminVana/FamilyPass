import { LockOpenRounded } from '@mui/icons-material';
import { Alert, Box, Button, Skeleton } from '@mui/material';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { buildVersions, ItemHistory } from '~/features/ItemHistory';
import { decryptRevisions, useAllDecryptedItems } from '~/features/VaultData';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultMemberNames } from '~/hooks/useVaultMemberNames';
import { useItemRevisionsQuery, useVaultsQuery } from '~/store';

import { useRestoreVersion } from './useRestoreVersion';

const Loading = () => {
  const { t } = useTranslation();
  return (
    <Box aria-busy="true" aria-label={t('itemLoading')} sx={{ maxWidth: 1100, mx: 'auto' }}>
      <Skeleton height={56} />
      <Skeleton height={56} />
      <Skeleton height={56} />
    </Box>
  );
};

export const ItemHistoryScene = () => {
  const { t } = useTranslation();
  const { itemId = '' } = useParams();
  const unlocked = useKeyRingUnlocked();
  const data = useAllDecryptedItems();
  const vaultsQuery = useVaultsQuery();

  const found = data.items.find((item) => item.id === itemId);
  const item = found?.status === 'ok' ? found : undefined;
  const vault = vaultsQuery.data?.find((candidate) => candidate.id === found?.vaultId);
  const summary = data.vaults.find((candidate) => candidate.id === found?.vaultId);

  const revisionsQuery = useItemRevisionsQuery(
    { vaultId: found?.vaultId ?? '', id: itemId },
    { skip: !item },
  );
  const restore = useRestoreVersion(vault, item?.source);
  const { nameOf } = useVaultMemberNames(found?.vaultId, { skip: summary?.type === 'Personal' });

  const revisions = useMemo(
    () =>
      unlocked && item && vault && revisionsQuery.data
        ? decryptRevisions(vault, item.source, revisionsQuery.data)
        : undefined,
    [unlocked, item, vault, revisionsQuery.data],
  );

  const back = `/items/${itemId}`;
  const title = item ? t('historyTitle', { title: item.payload.title }) : t('screenItemHistory');

  const unavailable = (heading: string, text: string) => (
    <EmptyState
      art={<LockOpenRounded sx={{ fontSize: 48 }} />}
      title={t(heading)}
      description={t(text)}
      actions={
        <Button component={Link} to="/items" variant="outlined">
          {t('itemBackToList')}
        </Button>
      }
    />
  );

  const retry = (
    <Button color="inherit" size="small" onClick={() => void revisionsQuery.refetch()}>
      {t('tryAgain')}
    </Button>
  );

  return (
    <AppPage title={title} backTo={back}>
      {item ? (
        !summary ? (
          <Loading />
        ) : revisionsQuery.isError ? (
          <Alert severity="error" action={retry} sx={{ maxWidth: 1100, mx: 'auto' }}>
            {t('historyLoadFailed')}
          </Alert>
        ) : revisions ? (
          <ItemHistory
            itemId={item.id}
            vaultId={item.vaultId}
            versions={buildVersions(item, revisions)}
            currentUserId={unlocked ? keyRing.userId : undefined}
            memberName={nameOf}
            canRestore={summary.permission !== 'View'}
            onRestore={restore}
          />
        ) : (
          <Loading />
        )
      ) : data.isLoading || (!found && data.isFetching) ? (
        <Loading />
      ) : found ? (
        unavailable('itemDamagedTitle', 'itemDamagedText')
      ) : (
        unavailable('itemNotFoundTitle', 'itemNotFoundText')
      )}
    </AppPage>
  );
};

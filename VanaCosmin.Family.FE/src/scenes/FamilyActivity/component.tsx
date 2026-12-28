import { Alert, Box, Skeleton, Stack } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { ActivityTimeline } from '~/features/ActivityTimeline';
import { AppPage } from '~/features/AppShell';
import { FamilyHeader } from '~/features/FamilyHeader';
import { FAMILY_FILTERS, useActivityContext, useActivityFeed } from '~/hooks/useActivity';
import { type FamilyActivityType, useFamilyQuery, useLazyFamilyActivityQuery } from '~/store';

export const FamilyActivity = () => {
  const { t } = useTranslation();
  const { familyId = '' } = useParams();
  const { data: family, isLoading } = useFamilyQuery(familyId);
  const [filter, setFilter] = useState<FamilyActivityType>();
  const [load] = useLazyFamilyActivityQuery();
  const feed = useActivityFeed(`${familyId}:${filter ?? 'all'}`, (before) =>
    load({ familyId, type: filter, before }).unwrap(),
  );
  const context = useActivityContext();

  const body = () => {
    if (isLoading)
      return (
        <Box aria-busy="true" aria-label={t('familyLoading')}>
          <Skeleton height={72} />
        </Box>
      );
    if (!family) return <Alert severity="warning">{t('familyNotFound')}</Alert>;
    return (
      <Stack spacing={3}>
        <FamilyHeader family={family} tab="activity" />
        <ActivityTimeline
          entries={feed.entries}
          context={context}
          filters={FAMILY_FILTERS}
          filter={filter}
          onFilterChange={(next) => setFilter(next as FamilyActivityType | undefined)}
          status={feed.status}
          hasMore={feed.hasMore}
          onLoadMore={() => void feed.loadMore()}
          onRetry={() => void feed.retry()}
        />
      </Stack>
    );
  };

  return (
    <AppPage title={family?.name ?? t('screenFamilyActivity')} backTo={`/families/${familyId}`}>
      <Box sx={{ maxWidth: 900, mx: 'auto' }}>{body()}</Box>
    </AppPage>
  );
};

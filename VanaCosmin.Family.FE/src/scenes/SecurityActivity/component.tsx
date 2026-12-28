import { Box } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ActivityTimeline } from '~/features/ActivityTimeline';
import { AppPage } from '~/features/AppShell';
import { ACCOUNT_FILTERS, useActivityContext, useActivityFeed } from '~/hooks/useActivity';
import { type AccountActivityType, useLazyAccountActivityQuery } from '~/store';

export const SecurityActivity = () => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<AccountActivityType>();
  const [load] = useLazyAccountActivityQuery();
  const feed = useActivityFeed(filter ?? 'all', (before) =>
    load({ type: filter, before }).unwrap(),
  );
  const context = useActivityContext();

  return (
    <AppPage title={t('screenSecurityActivity')} backTo="/settings">
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>
        <ActivityTimeline
          entries={feed.entries}
          context={context}
          filters={ACCOUNT_FILTERS}
          filter={filter}
          onFilterChange={(next) => setFilter(next as AccountActivityType | undefined)}
          status={feed.status}
          hasMore={feed.hasMore}
          onLoadMore={() => void feed.loadMore()}
          onRetry={() => void feed.retry()}
          showRequestInfo
        />
      </Box>
    </AppPage>
  );
};

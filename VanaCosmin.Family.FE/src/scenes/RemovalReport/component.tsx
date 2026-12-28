import { OpenInNewRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  List,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import { ItemTile } from '~/components/ItemTile';
import { AppPage } from '~/features/AppShell';
import { safeWebAddress } from '~/features/ItemDetails';
import { getRemovalReport } from '~/features/VaultRotation';

export const RemovalReport = () => {
  const { t } = useTranslation();
  const { vaultId = '', userId = '' } = useParams();
  const [report] = useState(() => getRemovalReport(vaultId, userId));
  const [changed, setChanged] = useState(() => new Set<string>());
  const back = `/vaults/${vaultId}`;

  const page = (content: React.ReactNode) => (
    <AppPage title={t('screenRemovalReport')} backTo={back}>
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>{content}</Box>
    </AppPage>
  );

  if (!report) {
    return page(
      <EmptyState
        title={t('removalReportGoneTitle')}
        description={t('removalReportGoneText')}
        actions={
          <Button component={Link} to={back} variant="outlined">
            {t('removalReportBack')}
          </Button>
        }
      />,
    );
  }

  const toggle = (id: string) =>
    setChanged((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return page(
    <Stack spacing={2.5}>
      <Alert severity="success">{t('removalReportDone', { name: report.name })}</Alert>
      <Typography variant="body1">
        {report.items.length === 0
          ? t('removalReportNoItems', { name: report.name })
          : t('removalReportIntro', { name: report.name, count: report.items.length })}
      </Typography>
      {report.items.length > 0 && (
        <Paper variant="outlined">
          <List aria-label={t('removalReportList')} disablePadding>
            {report.items.map((item) => {
              const url = item.url ? safeWebAddress(item.url) : undefined;
              return (
                <ItemTile
                  key={item.id}
                  title={item.title}
                  subtitle={item.deleted ? t('removalReportInTrash') : item.username || undefined}
                  type={item.type}
                  to={`/items/${item.id}?vault=${vaultId}`}
                  actionsWidth={{ xs: 14, sm: 26 }}
                  actions={
                    <Stack direction="row" alignItems="center" gap={1}>
                      {url && (
                        <Button
                          size="small"
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          endIcon={<OpenInNewRounded />}
                          sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
                        >
                          {t('removalReportOpenWebsite')}
                        </Button>
                      )}
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={changed.has(item.id)}
                            onChange={() => toggle(item.id)}
                          />
                        }
                        label={t('removalReportChanged')}
                      />
                    </Stack>
                  }
                />
              );
            })}
          </List>
        </Paper>
      )}
      <Alert severity="info">{t('removalReportWhy')}</Alert>
      <Stack direction="row" justifyContent="flex-end">
        <Button component={Link} to={back} variant="contained">
          {t('removalReportDoneButton')}
        </Button>
      </Stack>
    </Stack>,
  );
};

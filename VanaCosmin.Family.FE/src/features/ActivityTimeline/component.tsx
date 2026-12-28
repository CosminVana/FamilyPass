import {
  CheckCircleOutlineRounded,
  ErrorOutlineRounded,
  HistoryRounded,
  WarningAmberRounded,
} from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  ListSubheader,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import {
  type ActivityContext,
  type ActivityTone,
  describeEntry,
  groupByDay,
} from '~/hooks/useActivity';
import { formatDateToEULocale } from '~/localization';
import type { ActivityEntryResponse } from '~/store';

type Props = {
  entries: readonly ActivityEntryResponse[];
  context: ActivityContext;
  filters: readonly string[];
  filter: string | undefined;
  onFilterChange: (filter: string | undefined) => void;
  status: 'loading' | 'ready' | 'loadingMore' | 'failed';
  hasMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  showRequestInfo?: boolean;
};

const TONE_COLOR: Record<ActivityTone, string> = {
  error: 'error.main',
  warning: 'warning.main',
  success: 'success.main',
  neutral: 'text.secondary',
};

const ToneIcon = ({ tone }: { tone: ActivityTone }) => {
  if (tone === 'error') return <ErrorOutlineRounded fontSize="small" />;
  if (tone === 'warning') return <WarningAmberRounded fontSize="small" />;
  if (tone === 'success') return <CheckCircleOutlineRounded fontSize="small" />;
  return <HistoryRounded fontSize="small" />;
};

const time = (timestamp: string) =>
  new Date(timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export const ActivityTimeline = ({
  entries,
  context,
  filters,
  filter,
  onFilterChange,
  status,
  hasMore,
  onLoadMore,
  onRetry,
  showRequestInfo,
}: Props) => {
  const { t } = useTranslation();

  const chips = (
    <Stack direction="row" gap={1} flexWrap="wrap" role="group" aria-label={t('activityFilters')}>
      <Chip
        label={t('activityFilterAll')}
        color={filter ? 'default' : 'primary'}
        variant={filter ? 'outlined' : 'filled'}
        onClick={() => onFilterChange(undefined)}
        aria-pressed={!filter}
      />
      {filters.map((option) => (
        <Chip
          key={option}
          label={t(`activityFilter_${option}`)}
          color={filter === option ? 'primary' : 'default'}
          variant={filter === option ? 'filled' : 'outlined'}
          onClick={() => onFilterChange(option)}
          aria-pressed={filter === option}
        />
      ))}
    </Stack>
  );

  const body = () => {
    if (status === 'loading')
      return (
        <Box aria-busy="true" aria-label={t('activityLoading')}>
          <Skeleton height={56} />
          <Skeleton height={56} />
          <Skeleton height={56} />
        </Box>
      );
    if (status === 'failed' && entries.length === 0)
      return (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={onRetry}>
              {t('tryAgain')}
            </Button>
          }
        >
          {t('activityLoadFailed')}
        </Alert>
      );
    if (entries.length === 0)
      return (
        <Paper variant="outlined">
          <EmptyState
            headingLevel="h2"
            title={t('activityEmptyTitle')}
            description={t('activityEmpty')}
          />
        </Paper>
      );

    return (
      <Paper variant="outlined">
        <List disablePadding aria-label={t('activityList')}>
          {groupByDay(entries).map((group) => (
            <li key={group.day}>
              <ul style={{ padding: 0 }}>
                <ListSubheader sx={{ bgcolor: 'background.paper' }}>
                  {formatDateToEULocale(group.entries[0].timestamp, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </ListSubheader>
                {group.entries.map((entry) => {
                  const description = describeEntry(entry, context);
                  const detail = [
                    time(entry.timestamp),
                    showRequestInfo ? description.values.device || entry.userAgent : undefined,
                    showRequestInfo ? entry.ipAddress : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <ListItem key={entry.id} alignItems="flex-start" divider>
                      <ListItemAvatar>
                        <Avatar
                          aria-hidden="true"
                          sx={{ bgcolor: 'action.hover', color: TONE_COLOR[description.tone] }}
                        >
                          <ToneIcon tone={description.tone} />
                        </Avatar>
                      </ListItemAvatar>
                      <ListItemText
                        primary={t(description.key, description.values)}
                        secondary={
                          <>
                            <Typography component="span" variant="body2" color="text.secondary">
                              {detail}
                            </Typography>
                            {description.nextStep && (
                              <Typography component="span" variant="body2" display="block">
                                {t('activityWasntYou')}{' '}
                                <Link to={description.nextStep.to}>
                                  {t(description.nextStep.label)}
                                </Link>
                              </Typography>
                            )}
                          </>
                        }
                      />
                    </ListItem>
                  );
                })}
              </ul>
            </li>
          ))}
        </List>
      </Paper>
    );
  };

  return (
    <Stack spacing={2}>
      {chips}
      {body()}
      {status === 'failed' && entries.length > 0 && (
        <Alert severity="error">{t('activityLoadFailed')}</Alert>
      )}
      {hasMore && (
        <Box sx={{ textAlign: 'center' }}>
          <Button variant="outlined" onClick={onLoadMore} disabled={status === 'loadingMore'}>
            {t('activityLoadOlder')}
          </Button>
        </Box>
      )}
    </Stack>
  );
};

import { HistoryRounded, PersonRounded, RestoreRounded } from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Chip,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Paper,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppSnackbar } from '~/components/AppSnackbar';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { ItemDetails } from '~/features/ItemDetails';
import type { SaveFailure } from '~/features/ItemForm';

import { describeChanges, diffPayloads } from './changes';
import { formatDateTime, type Version } from './versions';

export type RestoreFailure = SaveFailure | 'conflict';

export type RestoreResult = 'restored' | RestoreFailure;

const FAILURE_TEXT: Record<RestoreFailure, string> = {
  conflict: 'historyRestoreConflict',
  tooLarge: 'itemSaveTooLarge',
  forbidden: 'itemSaveForbidden',
  locked: 'itemSaveLocked',
  failed: 'historyRestoreFailed',
  folder: 'itemSaveFolderGone',
};

type Props = {
  itemId: string;
  vaultId: string;
  versions: Version[];
  currentUserId?: string;
  memberName?: (userId: string) => string | undefined;
  canRestore: boolean;
  onRestore: (version: Version) => Promise<RestoreResult>;
};

export const ItemHistory = ({
  itemId,
  vaultId,
  versions,
  currentUserId,
  memberName,
  canRestore,
  onRestore,
}: Props) => {
  const { t, i18n } = useTranslation();
  const [selectedRevision, setSelectedRevision] = useState<number>();
  const [confirming, setConfirming] = useState<Version>();
  const [restoring, setRestoring] = useState(false);
  const [outcome, setOutcome] = useState<RestoreResult>();

  const earlier = versions.filter((version) => !version.isCurrent);
  const selected = earlier.find((version) => version.revision === selectedRevision) ?? earlier[0];

  const listFormat = new Intl.ListFormat(i18n.language, { style: 'long', type: 'conjunction' });
  const who = (version: Version) =>
    version.by === currentUserId
      ? t('historyByYou')
      : (memberName?.(version.by) ?? t('historyByMember'));

  const summary = (version: Version, index: number) => {
    if (!version.payload) return t('historyUnreadable');
    if (version.revision === 1) return t('historyCreated');

    const previous = versions[index + 1];
    if (previous?.payload && previous.revision === version.revision - 1) {
      const changes = diffPayloads(previous.payload, version.payload);
      return changes.length > 0
        ? describeChanges(
            changes,
            (key, values) => t(key, values),
            (items) => listFormat.format(items),
          )
        : t('historyNoChanges');
    }
    return t('historyEdited');
  };

  const confirmRestore = async () => {
    if (!confirming || restoring) return;
    setRestoring(true);
    const result = await onRestore(confirming);
    setRestoring(false);
    setConfirming(undefined);
    setOutcome(result);
  };

  const preview = selected && (
    <Box component="section" aria-labelledby="history-preview-title">
      <Typography variant="h6" component="h2" id="history-preview-title" sx={{ pb: 1 }}>
        {t('historyVersionFrom', { date: formatDateTime(selected.at) })}
      </Typography>
      <Paper variant="outlined" sx={{ p: 2 }}>
        {selected.payload ? (
          <>
            <Typography variant="subtitle1" component="p" sx={{ overflowWrap: 'anywhere' }}>
              {selected.payload.title}
            </Typography>
            <ItemDetails
              key={selected.revision}
              fieldsOnly
              item={{
                id: itemId,
                vaultId,
                revision: selected.revision,
                updatedAt: selected.at,
                updatedByUserId: selected.by,
                payload: selected.payload,
              }}
            />
            {canRestore && (
              <AppButton
                variant="outlined"
                fullWidth
                startIcon={<RestoreRounded />}
                sx={{ mt: 2 }}
                onClick={() => setConfirming(selected)}
              >
                {t('historyRestoreThis')}
              </AppButton>
            )}
          </>
        ) : (
          <Alert severity="warning">{t('historyUnreadableText')}</Alert>
        )}
      </Paper>
      {canRestore && selected.payload && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ pt: 1 }}>
          {t('historyRestoreHint')}
        </Typography>
      )}
    </Box>
  );

  return (
    <Box sx={{ maxWidth: 1100, mx: 'auto' }}>
      <Alert severity="info" icon={<HistoryRounded />} sx={{ mb: 3 }}>
        {t('historyInfo', { limit: 10 })}
      </Alert>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' },
          gap: 3,
          alignItems: 'start',
        }}
      >
        <Box component="section" aria-labelledby="history-versions-title">
          <Typography variant="h6" component="h2" id="history-versions-title" sx={{ pb: 1 }}>
            {t('historyVersions')}
          </Typography>
          <Paper variant="outlined">
            <List disablePadding aria-labelledby="history-versions-title">
              {versions.map((version, index) => {
                const date = formatDateTime(version.at);
                const text = (
                  <ListItemText
                    primary={summary(version, index)}
                    secondary={t('historyBy', { who: who(version), date })}
                    slotProps={{ primary: { noWrap: true } }}
                  />
                );
                const avatar = (
                  <ListItemAvatar>
                    <Avatar sx={{ width: 36, height: 36 }}>
                      <PersonRounded />
                    </Avatar>
                  </ListItemAvatar>
                );

                if (version.isCurrent) {
                  return (
                    <ListItem
                      key={version.revision}
                      divider={index < versions.length - 1}
                      secondaryAction={
                        <Chip size="small" color="primary" label={t('historyCurrent')} />
                      }
                    >
                      {avatar}
                      {text}
                    </ListItem>
                  );
                }

                return (
                  <ListItem
                    key={version.revision}
                    disablePadding
                    divider={index < versions.length - 1}
                    secondaryAction={
                      canRestore && version.payload ? (
                        <AppButton
                          size="small"
                          variant="text"
                          aria-label={t('historyRestoreVersion', { date })}
                          onClick={() => setConfirming(version)}
                        >
                          {t('historyRestore')}
                        </AppButton>
                      ) : undefined
                    }
                  >
                    <ListItemButton
                      selected={version.revision === selected?.revision}
                      onClick={() => setSelectedRevision(version.revision)}
                      sx={{ pr: 12 }}
                    >
                      {avatar}
                      {text}
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>
          </Paper>
          {earlier.length === 0 && (
            <Typography color="text.secondary" sx={{ pt: 2 }}>
              {t('historyNone')}
            </Typography>
          )}
        </Box>

        {preview}
      </Box>

      <ConfirmationDialog
        open={!!confirming}
        onCancel={() => !restoring && setConfirming(undefined)}
        onConfirm={() => void confirmRestore()}
        confirmBtnLabel={t('historyRestore')}
        confirmBtnStartIcon={<RestoreRounded />}
      >
        {t('historyRestoreText', { date: confirming ? formatDateTime(confirming.at) : '' })}
      </ConfirmationDialog>

      <AppSnackbar
        open={!!outcome}
        severity={outcome === 'restored' ? 'success' : 'error'}
        onClose={() => setOutcome(undefined)}
      >
        {outcome === 'restored' ? t('historyRestored') : outcome ? t(FAILURE_TEXT[outcome]) : ''}
      </AppSnackbar>
    </Box>
  );
};

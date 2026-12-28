import {
  ComputerRounded,
  ErrorOutlineRounded,
  PhoneAndroidRounded,
  PhoneIphoneRounded,
} from '@mui/icons-material';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AppButton } from '~/components/AppButton';
import { AppSnackbar } from '~/components/AppSnackbar';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import {
  type SessionResponse,
  useRevokeOtherSessionsMutation,
  useRevokeSessionMutation,
  useSessionsQuery,
} from '~/store';

import { deviceKind, deviceTitle, formatDateTime, formatLastActive } from './common';

const KIND_ICONS = {
  android: PhoneAndroidRounded,
  iphone: PhoneIphoneRounded,
  computer: ComputerRounded,
} as const;

type Pending = { kind: 'one'; session: SessionResponse } | { kind: 'others' };

const isNotFound = (error: unknown) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === 404;

const DeviceRow = ({
  session,
  onSignOut,
  disabled,
}: {
  session: SessionResponse;
  onSignOut?: () => void;
  disabled?: boolean;
}) => {
  const { t } = useTranslation();
  const Icon = KIND_ICONS[deviceKind(session)];
  const title = deviceTitle(session, t);
  const highlight = session.isNewDevice && !session.isCurrent;
  const activity = session.isCurrent
    ? t('deviceActiveNow')
    : t('deviceLastActive', { when: formatLastActive(session.lastUsedAt, t) });

  return (
    <ListItem
      sx={{ minHeight: 72, gap: 1, px: 2, py: 1.25, flexWrap: { xs: 'wrap', sm: 'nowrap' } }}
    >
      <ListItemAvatar sx={{ minWidth: 56 }}>
        <Box
          aria-hidden="true"
          sx={(theme) => ({
            display: 'grid',
            placeItems: 'center',
            width: 40,
            height: 40,
            borderRadius: '12px',
            bgcolor: highlight ? theme.palette.tint.error50 : theme.palette.tint.sky50,
            color: highlight ? theme.palette.textSafe.error : theme.palette.primary.main,
          })}
        >
          <Icon fontSize="small" />
        </Box>
      </ListItemAvatar>
      <ListItemText
        sx={{ minWidth: 0, flex: 1 }}
        primary={title}
        secondary={`${activity} ${t('deviceSignedInAt', { when: formatDateTime(session.createdAt) })}`}
        slotProps={{ primary: { fontWeight: 500 } }}
      />
      {session.isCurrent ? (
        <Chip label={t('deviceThisDevice')} color="success" size="small" variant="outlined" />
      ) : (
        <Stack direction="row" alignItems="center" gap={1}>
          {highlight && (
            <Chip label={t('deviceNew')} color="error" size="small" variant="outlined" />
          )}
          <Button
            size="small"
            color={highlight ? 'error' : 'inherit'}
            onClick={onSignOut}
            disabled={disabled}
            aria-label={t('deviceSignOutNamed', { device: title })}
          >
            {t('signOut')}
          </Button>
        </Stack>
      )}
    </ListItem>
  );
};

export const Devices = () => {
  const { t } = useTranslation();
  const { data: sessions, isLoading, isError, refetch } = useSessionsQuery();
  const [revokeSession] = useRevokeSessionMutation();
  const [revokeOthers] = useRevokeOtherSessionsMutation();
  const [pending, setPending] = useState<Pending>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<string>();
  const [acknowledged, setAcknowledged] = useState<string[]>([]);

  const current = sessions?.find((s) => s.isCurrent);
  const others = sessions?.filter((s) => !s.isCurrent) ?? [];
  const newDevice = others.find((s) => s.isNewDevice && !acknowledged.includes(s.id));

  const askToSignOut = (target: Pending) => {
    setPending(target);
    setConfirmOpen(true);
  };

  const confirmSignOut = async () => {
    if (!pending) return;
    const target = pending;
    setConfirmOpen(false);
    setBusy(true);
    setFailed(false);
    try {
      if (target.kind === 'one') {
        await revokeSession(target.session.id).unwrap();
        setDone(t('deviceSignedOut', { device: deviceTitle(target.session, t) }));
      } else {
        await revokeOthers().unwrap();
        setDone(t('deviceAllOthersSignedOut'));
      }
    } catch (error) {
      if (isNotFound(error)) void refetch();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const renderContent = () => {
    if (isLoading) {
      return (
        <Stack alignItems="center" sx={{ py: 6 }}>
          <CircularProgress aria-label={t('loading')} />
        </Stack>
      );
    }

    if (isError || !sessions) {
      return (
        <Alert
          severity="error"
          icon={<ErrorOutlineRounded />}
          action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>
              {t('tryAgain')}
            </Button>
          }
        >
          {t('devicesLoadFailed')}
        </Alert>
      );
    }

    return (
      <>
        {newDevice && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            <AlertTitle>{t('deviceNewAlertTitle')}</AlertTitle>
            {t('deviceNewAlertText', {
              device: deviceTitle(newDevice, t),
              when: formatDateTime(newDevice.createdAt),
            })}
            <Stack direction="row" gap={1} sx={{ mt: 1.5 }}>
              <AppButton
                size="small"
                color="error"
                disabled={busy}
                onClick={() => askToSignOut({ kind: 'one', session: newDevice })}
              >
                {t('deviceSignItOut')}
              </AppButton>
              <Button
                size="small"
                color="inherit"
                onClick={() => setAcknowledged((ids) => [...ids, newDevice.id])}
              >
                {t('deviceItWasMe')}
              </Button>
            </Stack>
          </Alert>
        )}

        {failed && (
          <Alert severity="error" sx={{ mb: 3 }} onClose={() => setFailed(false)}>
            {t('deviceSignOutFailed')}
          </Alert>
        )}

        {current && (
          <>
            <Typography variant="overline" component="h2" color="text.secondary">
              {t('deviceThisDevice')}
            </Typography>
            <Paper variant="outlined" sx={{ mb: 3 }}>
              <List disablePadding>
                <DeviceRow session={current} />
              </List>
            </Paper>
          </>
        )}

        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
          <Typography variant="overline" component="h2" color="text.secondary">
            {t('deviceOtherDevices')}
          </Typography>
          {others.length > 0 && (
            <Button
              size="small"
              color="error"
              disabled={busy}
              onClick={() => askToSignOut({ kind: 'others' })}
            >
              {t('deviceSignOutAllOthers')}
            </Button>
          )}
        </Stack>
        <Paper variant="outlined">
          {others.length === 0 ? (
            <Typography color="text.secondary" sx={{ px: 2, py: 3 }}>
              {t('deviceNoOthers')}
            </Typography>
          ) : (
            <List disablePadding>
              {others.map((session) => (
                <DeviceRow
                  key={session.id}
                  session={session}
                  disabled={busy}
                  onSignOut={() => askToSignOut({ kind: 'one', session })}
                />
              ))}
            </List>
          )}
        </Paper>

        <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 2 }}>
          <Trans
            i18nKey="devicesFootnote"
            components={{ changeLink: <Link to="/settings/master-password" /> }}
          />
        </Typography>
      </>
    );
  };

  return (
    <AppPage title={t('screenDevices')} backTo="/settings">
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>{renderContent()}</Box>

      <ConfirmationDialog
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSignOut()}
        confirmBtnColor="error"
        confirmBtnLabel={pending?.kind === 'others' ? t('deviceSignOutAllOthers') : t('signOut')}
      >
        {pending?.kind === 'one'
          ? t('deviceConfirmSignOut', { device: deviceTitle(pending.session, t) })
          : t('deviceConfirmSignOutOthers', { count: others.length })}
      </ConfirmationDialog>

      <AppSnackbar open={!!done} severity="success" onClose={() => setDone(undefined)}>
        {done}
      </AppSnackbar>
    </AppPage>
  );
};

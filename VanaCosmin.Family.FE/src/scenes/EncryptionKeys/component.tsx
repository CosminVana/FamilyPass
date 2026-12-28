import { DeleteOutlineRounded, SyncLockRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Paper,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { Fingerprint } from '~/components/Fingerprint';
import { RotateKeysDialog, takeAccountRotatedNotice } from '~/features/AccountRotation';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import {
  checkPins,
  type Contacts,
  keyChangedPath,
  ownFingerprint,
  type PinCheck,
  updateContacts,
  useContacts,
} from '~/hooks/useContacts';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { formatDateToEULocale } from '~/localization';
import { useAccountKeysQuery, useAppDispatch } from '~/store';

import { keyDetails, type PinnedRow, pinnedRows, removePin } from './common';

const TRUST_CHIP = {
  verified: { label: 'contactVerified', color: 'success' },
  tofu: { label: 'contactNotCompared', color: 'default' },
  rejected: { label: 'contactBlocked', color: 'error' },
} as const;

const Section = ({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) => (
  <Box component="section" aria-labelledby={id}>
    <Typography id={id} component="h2" variant="h6" sx={{ mb: 1.5 }}>
      {title}
    </Typography>
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      {children}
    </Paper>
  </Box>
);

export const EncryptionKeys = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const unlocked = useKeyRingUnlocked();
  const own = unlocked ? ownFingerprint() : undefined;
  const { data: keys } = useAccountKeysQuery();
  const contacts = useContacts();
  const [rotated] = useState(takeAccountRotatedNotice);
  const [rotating, setRotating] = useState(false);
  const [removing, setRemoving] = useState<PinnedRow>();
  const [removeFailed, setRemoveFailed] = useState(false);
  const [checks, setChecks] = useState<{ of: Contacts; result: Map<string, PinCheck> }>();

  const pins = contacts.status === 'ready' ? contacts.contacts : undefined;
  useEffect(() => {
    if (!pins || pins.size === 0) return;
    let active = true;
    dispatch(checkPins(pins))
      .then((result) => {
        if (active) setChecks({ of: pins, result });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [dispatch, pins]);
  const checkOf = (userId: string) =>
    checks?.of === pins ? checks?.result.get(userId) : undefined;

  const remove = async (row: PinnedRow) => {
    setRemoving(undefined);
    setRemoveFailed(false);
    try {
      await dispatch(updateContacts(removePin(row.userId)));
    } catch {
      setRemoveFailed(true);
    }
  };

  const details = keys ? keyDetails(keys) : undefined;
  const rows = contacts.status === 'ready' ? pinnedRows(contacts.contacts) : [];

  return (
    <AppPage title={t('screenEncryptionKeys')} backTo="/settings">
      <Stack spacing={3} sx={{ maxWidth: 720, mx: 'auto' }}>
        {rotated && <Alert severity="success">{t('rotateKeysDone')}</Alert>}

        <Section id="keys-fingerprint" title={t('encryptionKeysYourFingerprint')}>
          <Stack gap={2}>
            <Typography color="text.secondary">{t('encryptionKeysFingerprintHint')}</Typography>
            {own && <Fingerprint value={own} label={t('encryptionKeysYourFingerprint')} />}
          </Stack>
        </Section>

        <Section id="keys-details" title={t('encryptionKeysDetails')}>
          {details ? (
            <Stack component="dl" spacing={1} sx={{ m: 0 }}>
              <Typography component="div">
                <b>{t('encryptionKeysVersion')}</b> {details.accountKeyVersion}
              </Typography>
              <Typography component="div">
                <b>{t('encryptionKeysCreated')}</b>{' '}
                {formatDateToEULocale(details.createdAt, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </Typography>
              <Typography component="div">
                <b>{t('encryptionKeysKdf')}</b>{' '}
                {t('encryptionKeysKdfValue', {
                  memory: details.memoryMiB,
                  iterations: details.iterations,
                })}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t('encryptionKeysKdfNote')}
              </Typography>
            </Stack>
          ) : (
            <Skeleton height={64} />
          )}
        </Section>

        <Section id="keys-contacts" title={t('encryptionKeysContacts')}>
          {removeFailed && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {t('encryptionKeysRemovePinFailed')}
            </Alert>
          )}
          {contacts.status === 'failed' ? (
            <Alert severity="error">{t('encryptionKeysContactsFailed')}</Alert>
          ) : contacts.status !== 'ready' ? (
            <Skeleton height={64} />
          ) : rows.length === 0 ? (
            <Typography color="text.secondary">{t('encryptionKeysNoContacts')}</Typography>
          ) : (
            <List disablePadding>
              {rows.map((row) => (
                <ListItem
                  key={row.userId}
                  disableGutters
                  divider
                  secondaryAction={
                    <Tooltip title={t('encryptionKeysRemovePin')}>
                      <IconButton
                        edge="end"
                        aria-label={t('encryptionKeysRemovePinFor', { name: row.label })}
                        onClick={() => setRemoving(row)}
                      >
                        <DeleteOutlineRounded />
                      </IconButton>
                    </Tooltip>
                  }
                >
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <span>{row.label}</span>
                        <Chip
                          size="small"
                          label={t(TRUST_CHIP[row.trust].label)}
                          color={TRUST_CHIP[row.trust].color}
                        />
                        {checkOf(row.userId) === 'changed' && (
                          <Chip
                            size="small"
                            color="error"
                            variant="outlined"
                            clickable
                            component={RouterLink}
                            to={keyChangedPath(row.userId, '/settings/keys')}
                            label={t('contactKeyChanged')}
                          />
                        )}
                        {checkOf(row.userId) === 'gone' && (
                          <Chip size="small" variant="outlined" label={t('contactGone')} />
                        )}
                      </Stack>
                    }
                    secondary={
                      <Box component="span" sx={{ fontFamily: 'monospace', fontSize: 12 }}>
                        {row.fingerprint}
                      </Box>
                    }
                  />
                </ListItem>
              ))}
            </List>
          )}
        </Section>

        <Section id="keys-rotate" title={t('encryptionKeysRotate')}>
          <Stack spacing={2} alignItems="flex-start">
            <Typography color="text.secondary">{t('encryptionKeysRotateText')}</Typography>
            <Button
              variant="outlined"
              color="error"
              startIcon={<SyncLockRounded />}
              onClick={() => setRotating(true)}
            >
              {t('encryptionKeysRotateAction')}
            </Button>
          </Stack>
        </Section>
      </Stack>

      <ConfirmationDialog
        open={!!removing}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => removing && void remove(removing)}
        confirmBtnLabel={t('encryptionKeysRemovePin')}
        confirmBtnColor="error"
      >
        {t('encryptionKeysRemovePinConfirm', { name: removing?.label ?? '' })}
      </ConfirmationDialog>
      <RotateKeysDialog open={rotating} onClose={() => setRotating(false)} />
    </AppPage>
  );
};

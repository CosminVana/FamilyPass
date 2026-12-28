import { DeleteForeverRounded, LogoutRounded, SwapHorizRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';

import { AppButton } from '~/components/AppButton';
import { AppSnackbar } from '~/components/AppSnackbar';
import { AppTextField } from '~/components/AppTextField';
import { SettingRow } from '~/components/SettingRow';
import { keyRing } from '~/crypto';
import { AppSelect } from '~/features/AppSelect';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { FamilyHeader } from '~/features/FamilyHeader';
import {
  blockingVaults,
  deleteConfirmed,
  familyNameProblem,
  familySettingsView,
  MAX_FAMILY_NAME_LENGTH,
  memberName,
  settingsOutcome,
  transferCandidates,
} from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useStepUp } from '~/hooks/useStepUp';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import {
  type FamilyResponse,
  useDeleteFamilyMutation,
  useFamilyMembersQuery,
  useFamilyQuery,
  useLeaveFamilyMutation,
  useTransferFamilyOwnershipMutation,
  useUpdateFamilyMutation,
} from '~/store';

type Blocked = { reason: 'leave' | 'delete'; vaultIds: string[] };

const SUCCESS_NOTICES = new Set(['familyRenamed', 'familyOwnershipTransferred']);

const FAILURE_TEXT = {
  conflict: 'familySettingsConflict',
  forbidden: 'familySettingsForbidden',
  invalid: 'familySettingsInvalid',
  failed: 'familySettingsFailed',
} as const;

const RenameSection = ({ family, editable }: { family: FamilyResponse; editable: boolean }) => {
  const { t } = useTranslation();
  const [name, setName] = useState(family.name);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ severity: 'success' | 'error'; key: string }>();
  const [update] = useUpdateFamilyMutation();
  const problem = familyNameProblem(name);

  const save = async () => {
    setTouched(true);
    if (problem || name.trim() === family.name) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const updated = await update({
        familyId: family.id,
        name: name.trim(),
        rowVersion: family.rowVersion,
      }).unwrap();
      setName(updated.name);
      setMessage({ severity: 'success', key: 'familyRenamed' });
    } catch (error) {
      const outcome = settingsOutcome(error);
      setMessage({
        severity: 'error',
        key:
          outcome.result === 'blocked' || outcome.result === 'done'
            ? FAILURE_TEXT.failed
            : FAILURE_TEXT[outcome.result],
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box component="section" aria-labelledby="family-name-heading">
      <Typography id="family-name-heading" component="h2" variant="h6" sx={{ mb: 1.5 }}>
        {t('familyNameHeading')}
      </Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          {editable ? (
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              gap={1.5}
              alignItems={{ sm: 'flex-start' }}
            >
              <AppTextField
                label={t('familyName')}
                value={name}
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => setTouched(true)}
                error={touched && !!problem}
                helperText={
                  touched && problem
                    ? t(problem === 'required' ? 'familyNameRequired' : 'familyNameTooLong', {
                        max: MAX_FAMILY_NAME_LENGTH,
                      })
                    : undefined
                }
                sx={{ flex: 1 }}
              />
              <AppButton
                onClick={() => void save()}
                disabled={busy || name.trim() === family.name}
                sx={{ minHeight: 56 }}
              >
                {t('save')}
              </AppButton>
            </Stack>
          ) : (
            <Typography>{family.name}</Typography>
          )}
          {message && <Alert severity={message.severity}>{t(message.key)}</Alert>}
          <Typography variant="body2" color="text.secondary">
            {t('familyNameVisible')}
          </Typography>
        </Stack>
      </Paper>
    </Box>
  );
};

export const FamilySettings = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { familyId = '' } = useParams();
  const { data: family, isLoading, isError, refetch } = useFamilyQuery(familyId);
  const view = familySettingsView(family?.myRole);
  const { data: members = [] } = useFamilyMembersQuery(familyId, { skip: !view.canTransfer });
  const { vaults, blocked: brokenVaults } = useVaultSummaries();
  const unlocked = useKeyRingUnlocked();
  const viewerId = unlocked ? keyRing.userId : undefined;
  const { requireStepUp } = useStepUp();
  const [transfer] = useTransferFamilyOwnershipMutation();
  const [leaveFamily] = useLeaveFamilyMutation();
  const [deleteFamily] = useDeleteFamilyMutation();
  const [newOwner, setNewOwner] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [confirm, setConfirm] = useState<'transfer' | 'leave' | 'delete'>();
  const [typedName, setTypedName] = useState('');
  const [blocked, setBlocked] = useState<Blocked>();

  const candidates = transferCandidates(members, viewerId);

  const run = async (
    action: () => Promise<unknown>,
    onDone: () => void,
    reason?: Blocked['reason'],
  ) => {
    setBusy(true);
    setBlocked(undefined);
    try {
      await action();
      onDone();
    } catch (error) {
      const outcome = settingsOutcome(error);
      if (outcome.result === 'blocked' && reason)
        setBlocked({ reason, vaultIds: outcome.vaultIds });
      else if (outcome.result !== 'done' && outcome.result !== 'blocked')
        setNotice(
          reason === 'leave' && outcome.result === 'conflict'
            ? 'familyLeaveOwner'
            : FAILURE_TEXT[outcome.result],
        );
      else setNotice(FAILURE_TEXT.failed);
    } finally {
      setBusy(false);
    }
  };

  const confirmTransfer = async () => {
    setConfirm(undefined);
    if (!(await requireStepUp())) return;
    await run(
      () => transfer({ familyId, newOwnerId: newOwner }).unwrap(),
      () => {
        setNewOwner('');
        setNotice('familyOwnershipTransferred');
      },
    );
  };

  const confirmLeave = () => {
    setConfirm(undefined);
    void run(
      () => leaveFamily(familyId).unwrap(),
      () => void navigate('/families', { replace: true, state: { notice: 'familyLeft' } }),
      'leave',
    );
  };

  const confirmDelete = () => {
    setConfirm(undefined);
    setTypedName('');
    void run(
      () => deleteFamily(familyId).unwrap(),
      () => void navigate('/families', { replace: true, state: { notice: 'familyDeleted' } }),
      'delete',
    );
  };

  const body = () => {
    if (isLoading)
      return (
        <Box aria-busy="true" aria-label={t('familyLoading')}>
          <Skeleton height={72} />
          <Skeleton height={120} />
        </Box>
      );
    if (!family)
      return (
        <Alert
          severity={isError ? 'error' : 'warning'}
          action={
            isError ? (
              <Button color="inherit" size="small" onClick={() => void refetch()}>
                {t('tryAgain')}
              </Button>
            ) : undefined
          }
        >
          {t(isError ? 'familyLoadFailed' : 'familyNotFound')}
        </Alert>
      );

    const blockers = blocked ? blockingVaults(blocked.vaultIds, [...vaults, ...brokenVaults]) : [];

    return (
      <Stack spacing={3}>
        <FamilyHeader family={family} tab="settings" />

        <RenameSection key={family.rowVersion} family={family} editable={view.canRename} />

        {view.canTransfer && (
          <Box component="section" aria-labelledby="family-transfer-heading">
            <Typography id="family-transfer-heading" component="h2" variant="h6" sx={{ mb: 1.5 }}>
              {t('familyTransferHeading')}
            </Typography>
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  {t('familyTransferText')}
                </Typography>
                {candidates.length > 0 ? (
                  <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
                    <AppSelect
                      label={t('familyTransferTo')}
                      value={newOwner}
                      disabled={busy}
                      onChange={(event) => setNewOwner(event.target.value as string)}
                    >
                      {candidates.map((member) => (
                        <MenuItem key={member.userId} value={member.userId}>
                          {memberName(member)} · {t(`familyRole${member.role}`)}
                        </MenuItem>
                      ))}
                    </AppSelect>
                    <Button
                      variant="outlined"
                      startIcon={<SwapHorizRounded />}
                      disabled={busy || !newOwner}
                      onClick={() => setConfirm('transfer')}
                      sx={{ minHeight: 56 }}
                    >
                      {t('familyTransfer')}
                    </Button>
                  </Stack>
                ) : (
                  <Typography variant="body2">{t('familyTransferNobody')}</Typography>
                )}
              </Stack>
            </Paper>
          </Box>
        )}

        {blocked && (
          <Alert severity="warning" onClose={() => setBlocked(undefined)}>
            <Typography variant="body2" sx={{ mb: 1 }}>
              {t(blocked.reason === 'leave' ? 'familyLeaveBlocked' : 'familyDeleteBlocked')}
            </Typography>
            <List dense disablePadding aria-label={t('familyBlockingVaults')}>
              {blockers.map((vault) => (
                <ListItem key={vault.id} disableGutters>
                  {vault.known ? (
                    <ListItemText
                      primary={
                        <Link to={`/vaults/${vault.id}`}>{vault.name ?? t('vaultUnnamed')}</Link>
                      }
                    />
                  ) : (
                    <ListItemText primary={t('familyVaultNotYours')} />
                  )}
                </ListItem>
              ))}
            </List>
          </Alert>
        )}

        <Paper variant="outlined">
          <SettingRow
            icon={<LogoutRounded />}
            title={t('familyLeaveTitle')}
            description={t(view.canLeave ? 'familyLeaveDescription' : 'familyLeaveOwner')}
            action={
              <Button
                variant="outlined"
                size="small"
                disabled={busy || !view.canLeave}
                onClick={() => setConfirm('leave')}
              >
                {t('familyLeave')}
              </Button>
            }
          />
          {view.canDelete && (
            <SettingRow
              danger
              icon={<DeleteForeverRounded />}
              title={t('familyDeleteTitle')}
              description={t('familyDeleteDescription')}
              action={
                <Button
                  variant="outlined"
                  color="error"
                  size="small"
                  disabled={busy}
                  onClick={() => setConfirm('delete')}
                >
                  {t('delete')}
                </Button>
              }
            />
          )}
        </Paper>

        {confirm === 'transfer' && (
          <ConfirmationDialog
            open
            confirmBtnLabel={t('familyTransfer')}
            onCancel={() => setConfirm(undefined)}
            onConfirm={() => void confirmTransfer()}
          >
            {t('familyTransferConfirm', {
              name: memberName(
                candidates.find((member) => member.userId === newOwner) ?? {
                  displayName: null,
                  email: '',
                },
              ),
            })}
          </ConfirmationDialog>
        )}
        {confirm === 'leave' && (
          <ConfirmationDialog
            open
            confirmBtnColor="error"
            confirmBtnLabel={t('familyLeave')}
            onCancel={() => setConfirm(undefined)}
            onConfirm={confirmLeave}
          >
            {t('familyLeaveConfirm', { name: family.name })}
          </ConfirmationDialog>
        )}
        <Dialog
          open={confirm === 'delete'}
          onClose={() => setConfirm(undefined)}
          aria-labelledby="family-delete-title"
        >
          <DialogTitle id="family-delete-title">{t('familyDeleteTitle')}</DialogTitle>
          <DialogContent>
            <DialogContentText sx={{ mb: 2 }}>
              {t('familyDeleteConfirm', { name: family.name })}
            </DialogContentText>
            <AppTextField
              label={t('familyDeleteTypeName')}
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              autoComplete="off"
              fullWidth
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirm(undefined)}>{t('cancel')}</Button>
            <Button
              color="error"
              variant="contained"
              disabled={!deleteConfirmed(typedName, family.name)}
              onClick={confirmDelete}
            >
              {t('familyDeleteTitle')}
            </Button>
          </DialogActions>
        </Dialog>
      </Stack>
    );
  };

  return (
    <AppPage title={family?.name ?? t('screenFamilySettings')} backTo={`/families/${familyId}`}>
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>{body()}</Box>
      <AppSnackbar
        open={!!notice}
        severity={notice && SUCCESS_NOTICES.has(notice) ? 'success' : 'error'}
        onClose={() => setNotice(undefined)}
      >
        {notice && t(notice)}
      </AppSnackbar>
    </AppPage>
  );
};

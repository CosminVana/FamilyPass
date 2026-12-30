import { DeleteForeverRounded, ErrorOutlineRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Link,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { AppButton } from '~/components/AppButton';
import { StepList } from '~/components/StepList';
import {
  canDeleteAccount,
  type DeleteAccountResult,
  type DeletionEntry,
  type DeletionStep,
  deletionSteps,
  readyToConfirm,
  useDeleteAccount,
} from '~/features/AccountDeletion';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { HandOverDialog } from '~/features/VaultPeople';
import { useVaultActions } from '~/hooks/useVaultActions';
import { useVaultMemberActions } from '~/hooks/useVaultMembers';
import { useVaultSummaries, type VaultSummary } from '~/hooks/useVaultSummaries';
import { useAccountDeletionBlockersQuery, useAccountDetailsQuery } from '~/store';

const STEP_TITLE: Record<DeletionStep['key'], string> = {
  sharedVaults: 'deleteAccountStepShared',
  otherVaults: 'deleteAccountStepOther',
  families: 'deleteAccountStepFamilies',
  myVault: 'deleteAccountStepMyVault',
};

const RESULT_TEXT: Partial<Record<DeleteAccountResult, string>> = {
  blocked: 'deleteAccountBlocked',
  locked: 'deleteAccountLocked',
  failed: 'deleteAccountFailed',
};

export const DeleteAccount = () => {
  const { t } = useTranslation();
  const { data: blockers, isLoading, isError, refetch } = useAccountDeletionBlockersQuery();
  const { data: account } = useAccountDetailsQuery();
  const { vaults } = useVaultSummaries();
  const { remove, handOver } = useVaultActions();
  const { leave } = useVaultMemberActions();
  const deleteAccount = useDeleteAccount();

  const [confirmVault, setConfirmVault] = useState<{ vaultId: string; name: string }>();
  const [handingOver, setHandingOver] = useState<VaultSummary>();
  const [pending, setPending] = useState<string>();
  const [stepFailed, setStepFailed] = useState(false);
  const [typedEmail, setTypedEmail] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<DeleteAccountResult>();

  const vaultOf = (vaultId: string) => vaults.find((vault) => vault.id === vaultId);
  const nameOf = (vaultId: string) => vaultOf(vaultId)?.name;
  const vaultName = (name: string | undefined) => name || t('deleteAccountUnnamedVault');

  const runStep = async (id: string, action: () => Promise<string>) => {
    setPending(id);
    setStepFailed(false);
    const outcome = await action();
    setPending(undefined);
    if (outcome !== 'done') setStepFailed(true);
    void refetch();
  };

  const submit = async () => {
    if (!blockers) return;
    setDeleting(true);
    setResult(undefined);
    const outcome = await deleteAccount(blockers.personalVaultId);
    if (outcome === 'done') return;
    setDeleting(false);
    setResult(outcome);
    if (outcome === 'blocked') void refetch();
  };

  const entryAction = (entry: DeletionEntry) => {
    const busy = pending !== undefined || deleting;
    switch (entry.kind) {
      case 'ownedVault': {
        const vault = vaultOf(entry.vaultId);
        return (
          <Stack direction="row" gap={1}>
            {vault && vault.memberCount > 1 && (
              <Button size="small" disabled={busy} onClick={() => setHandingOver(vault)}>
                {t('deleteAccountHandOverVault')}
              </Button>
            )}
            <Button
              size="small"
              color="error"
              disabled={busy}
              onClick={() =>
                setConfirmVault({ vaultId: entry.vaultId, name: vaultName(entry.name) })
              }
            >
              {t('deleteAccountDeleteVault')}
            </Button>
          </Stack>
        );
      }
      case 'membership':
        if (entry.action === 'wait') return null;
        if (entry.action === 'handOver')
          return (
            <Button size="small" component={RouterLink} to={`/vaults/${entry.vaultId}`}>
              {t('deleteAccountReview')}
            </Button>
          );
        return (
          <Button
            size="small"
            disabled={busy}
            onClick={() => void runStep(entry.vaultId, () => leave(entry.vaultId))}
          >
            {pending === entry.vaultId ? (
              <CircularProgress size={16} color="inherit" />
            ) : (
              t(entry.action === 'decline' ? 'deleteAccountDecline' : 'deleteAccountLeave')
            )}
          </Button>
        );
      case 'family':
        return (
          <Button size="small" component={RouterLink} to={`/families/${entry.familyId}/settings`}>
            {t(entry.action === 'delete' ? 'deleteAccountDeleteFamily' : 'deleteAccountTransfer')}
          </Button>
        );
    }
  };

  const entryText = (entry: DeletionEntry) => {
    switch (entry.kind) {
      case 'ownedVault':
        return { primary: vaultName(entry.name), secondary: undefined };
      case 'membership':
        return {
          primary: vaultName(entry.name),
          secondary:
            entry.action === 'handOver'
              ? t('deleteAccountHandOver')
              : entry.action === 'wait'
                ? t('deleteAccountAccessEnded')
                : entry.action === 'decline'
                  ? t('deleteAccountInvitation')
                  : undefined,
        };
      case 'family':
        return {
          primary: entry.name,
          secondary: t(
            entry.action === 'delete' ? 'deleteAccountFamilyAlone' : 'deleteAccountFamilyOwner',
          ),
        };
    }
  };

  const summary = (step: DeletionStep) => {
    if (step.key === 'myVault') return step.done ? undefined : t('deleteAccountMyVaultText');
    return step.entries.map((entry) => entryText(entry).primary).join(', ') || undefined;
  };

  const currentStepPanel = (step: DeletionStep) => (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Typography component="h2" variant="subtitle1" fontWeight={500} sx={{ mb: 1 }}>
        {t(STEP_TITLE[step.key])}
      </Typography>
      <Stack component="ul" sx={{ p: 0, m: 0 }} spacing={1.5}>
        {step.entries.map((entry) => {
          const text = entryText(entry);
          const key = entry.kind === 'family' ? entry.familyId : entry.vaultId;
          return (
            <Stack
              component="li"
              key={key}
              direction="row"
              alignItems="center"
              spacing={1}
              sx={{ listStyle: 'none' }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap>
                  {text.primary}
                </Typography>
                {text.secondary && (
                  <Typography variant="caption" color="text.secondary">
                    {text.secondary}
                  </Typography>
                )}
              </Box>
              {entryAction(entry)}
            </Stack>
          );
        })}
      </Stack>
      {stepFailed && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t('deleteAccountStepFailed')}
        </Alert>
      )}
    </Paper>
  );

  const body = () => {
    if (isLoading) return <Skeleton variant="rounded" height={240} aria-label={t('loading')} />;
    if (isError || !blockers) return <Alert severity="error">{t('deleteAccountLoadFailed')}</Alert>;

    const ready = readyToConfirm(blockers);
    const steps = deletionSteps(blockers, nameOf);
    const current = steps.find((step) => !step.done && step.key !== 'myVault');
    const enabled =
      !deleting && canDeleteAccount({ blockers, typedEmail, email: account?.email, acknowledged });

    return (
      <Stack spacing={3}>
        <Alert severity="error" icon={<ErrorOutlineRounded />}>
          <Typography fontWeight={500}>{t('deleteAccountWarningTitle')}</Typography>
          {t('deleteAccountWarningText')}
        </Alert>

        <Box>
          <Typography component="h2" variant="subtitle1" fontWeight={500} sx={{ mb: 1 }}>
            {t('deleteAccountStepsTitle')}
          </Typography>
          <Paper variant="outlined">
            <StepList
              label={t('deleteAccountStepsTitle')}
              steps={steps.map((step) => ({
                id: step.key,
                title: t(STEP_TITLE[step.key]),
                description: summary(step),
                done: step.done,
              }))}
            />
          </Paper>
        </Box>

        {current && currentStepPanel(current)}

        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            <Typography component="h2" variant="subtitle1" fontWeight={500}>
              {t('deleteAccountConfirmTitle')}
            </Typography>
            {!ready && (
              <Typography variant="body2" color="text.secondary">
                {t('deleteAccountConfirmLater')}
              </Typography>
            )}
            <TextField
              label={t('deleteAccountTypeEmail')}
              value={typedEmail}
              onChange={(event) => setTypedEmail(event.target.value)}
              disabled={!ready || deleting}
              autoComplete="off"
              fullWidth
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                  disabled={!ready || deleting}
                />
              }
              label={t('deleteAccountAcknowledge')}
            />
            <Typography variant="body2" color="text.secondary">
              {t('deleteAccountCopyFirst')}{' '}
              <Link component={RouterLink} to="/settings/export">
                {t('screenExport')}
              </Link>
            </Typography>
            {result && RESULT_TEXT[result] && (
              <Alert severity="error">{t(RESULT_TEXT[result])}</Alert>
            )}
            <Stack direction="row" justifyContent="flex-end">
              <AppButton
                color="error"
                onClick={() => void submit()}
                disabled={!enabled}
                startIcon={
                  deleting ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : (
                    <DeleteForeverRounded />
                  )
                }
              >
                {deleting ? t('deleteAccountDeleting') : t('deleteAccountAction')}
              </AppButton>
            </Stack>
          </Stack>
        </Paper>
      </Stack>
    );
  };

  return (
    <AppPage title={t('screenDeleteAccount')} backTo="/settings">
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>{body()}</Box>
      {handingOver && (
        <HandOverDialog
          vault={handingOver}
          onCancel={() => setHandingOver(undefined)}
          onConfirm={(newOwnerUserId) => {
            setHandingOver(undefined);
            void runStep(handingOver.id, () => handOver(handingOver, newOwnerUserId));
          }}
        />
      )}
      {confirmVault && (
        <ConfirmationDialog
          open
          confirmBtnColor="error"
          confirmBtnLabel={t('deleteAccountDeleteVault')}
          onCancel={() => setConfirmVault(undefined)}
          onConfirm={() => {
            const { vaultId } = confirmVault;
            setConfirmVault(undefined);
            void runStep(vaultId, () => remove(vaultId));
          }}
        >
          {t('deleteAccountDeleteVaultConfirm', { name: confirmVault.name })}
        </ConfirmationDialog>
      )}
    </AppPage>
  );
};

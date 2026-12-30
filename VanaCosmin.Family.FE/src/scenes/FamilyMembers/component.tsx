import { MoreVertRounded, PersonAddAlt1Rounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { FamilyHeader } from '~/features/FamilyHeader';
import {
  rotationAlarm,
  RotationProgressDialog,
  RotationQuestionDialog,
  saveRemovalReport,
  useVaultRotation,
} from '~/features/VaultRotation';
import {
  addableVaults,
  canChangeRole,
  canRemoveMember,
  copyInvitationPlan,
  memberName,
  vaultsToRotate,
} from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { recordDepartures } from '~/hooks/useVaultMembers';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import {
  type FamilyInvitationResponse,
  type FamilyMemberResponse,
  isTooManyRequests,
  useAppDispatch,
  useCreateFamilyInvitationMutation,
  useFamilyInvitationsQuery,
  useFamilyMembersQuery,
  useFamilyQuery,
  useRemoveFamilyMemberMutation,
  useRevokeFamilyInvitationMutation,
  useUpdateFamilyMemberMutation,
} from '~/store';

import { AddToVaultsDialog } from './AddToVaultsDialog';

const ROLES = ['Owner', 'Admin', 'Member'] as const;

export const FamilyMembers = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { familyId = '' } = useParams();
  const { data: family, isLoading: familyLoading, isError: familyError } = useFamilyQuery(familyId);
  const isAdmin = family?.myRole === 'Owner' || family?.myRole === 'Admin';
  const { data: members = [], isLoading } = useFamilyMembersQuery(familyId);
  const { data: invitations = [] } = useFamilyInvitationsQuery(familyId, { skip: !isAdmin });
  const { vaults } = useVaultSummaries();
  const unlocked = useKeyRingUnlocked();
  const viewerId = unlocked ? keyRing.userId : undefined;
  const [updateMember] = useUpdateFamilyMemberMutation();
  const [removeMember] = useRemoveFamilyMemberMutation();
  const [revoke] = useRevokeFamilyInvitationMutation();
  const [resend] = useCreateFamilyInvitationMutation();
  const { rotate, progress, question } = useVaultRotation();
  const [menu, setMenu] = useState<{ anchor: HTMLElement; member: FamilyMemberResponse }>();
  const [removing, setRemoving] = useState<FamilyMemberResponse>();
  const [adding, setAdding] = useState<FamilyMemberResponse>();
  const [notice, setNotice] = useState<{
    key: string;
    severity: 'success' | 'warning';
    name?: string;
  }>();
  const [reports, setReports] = useState<{ vaultId: string; name: string; userId: string }[]>([]);

  const vaultName = (vaultId: string) =>
    vaults.find((vault) => vault.id.toLowerCase() === vaultId.toLowerCase())?.name ??
    t('vaultUnnamed');

  const changeRole = async (member: FamilyMemberResponse, role: 'Admin' | 'Member') => {
    try {
      await updateMember({ familyId, userId: member.userId, role }).unwrap();
      setNotice({ key: 'familyRoleChanged', severity: 'success' });
    } catch {
      setNotice({ key: 'familyActionFailed', severity: 'warning' });
    }
  };

  const confirmRemove = async () => {
    const member = removing;
    setRemoving(undefined);
    if (!member) return;
    let vaultIds: string[];
    try {
      vaultIds = (await removeMember({ familyId, userId: member.userId }).unwrap()).vaultIds;
    } catch {
      setNotice({ key: 'familyActionFailed', severity: 'warning' });
      return;
    }
    const done: typeof reports = [];
    let stopped = 0;
    let alarm: string | undefined;
    for (const vault of vaultsToRotate(vaultIds, vaults)) {
      await dispatch(recordDepartures(vault.id, [member.userId]));
      const outcome = await rotate(vault.id, { removed: [member.userId] });
      if (outcome.result === 'done') {
        saveRemovalReport(vault.id, member.userId, {
          name: memberName(member),
          items: outcome.report,
        });
        done.push({
          vaultId: vault.id,
          name: vault.name ?? t('vaultUnnamed'),
          userId: member.userId,
        });
      } else {
        stopped += 1;
        alarm ??= rotationAlarm(outcome);
      }
    }
    setReports(done);
    if (alarm) {
      setNotice({
        key: alarm,
        severity: 'warning',
        name: memberName(member),
      });
      return;
    }
    const waiting = vaultIds.length - done.length;
    setNotice({
      key: stopped > 0 || waiting > 0 ? 'familyMemberRemovedPending' : 'familyMemberRemoved',
      severity: stopped > 0 ? 'warning' : 'success',
    });
  };

  const memberRow = (member: FamilyMemberResponse) => {
    const name = memberName(member);
    const self = member.userId.toLowerCase() === viewerId?.toLowerCase();
    const removable = canRemoveMember(family?.myRole, viewerId, member);
    const addable = isAdmin ? addableVaults(vaults, familyId, member) : [];
    return (
      <ListItem
        key={member.userId}
        data-member={member.userId}
        sx={{ minHeight: 68, gap: 2, flexWrap: 'wrap' }}
      >
        <ListItemText
          primary={self ? t('familyMemberYou', { name }) : name}
          secondary={[
            member.email && member.email !== name ? member.email : undefined,
            member.vaultIds.length > 0
              ? t('familyMemberVaults', { count: member.vaultIds.length })
              : t('familyMemberNoVaults'),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {canChangeRole(family?.myRole, member) ? (
          <Select
            size="small"
            value={member.role}
            inputProps={{ 'aria-label': t('familyRoleOf', { name }) }}
            onChange={(event) => void changeRole(member, event.target.value as 'Admin' | 'Member')}
          >
            <MenuItem value="Admin">{t('familyRoleAdmin')}</MenuItem>
            <MenuItem value="Member">{t('familyRoleMember')}</MenuItem>
          </Select>
        ) : (
          <Chip size="small" label={t(`familyRole${member.role}`)} />
        )}
        {(removable || addable.length > 0) && (
          <IconButton
            aria-label={t('familyMemberActions', { name })}
            onClick={(event) => setMenu({ anchor: event.currentTarget, member })}
          >
            <MoreVertRounded />
          </IconButton>
        )}
      </ListItem>
    );
  };

  const invitationRow = (invitation: FamilyInvitationResponse) => (
    <ListItem
      key={invitation.id}
      data-invitation={invitation.id}
      sx={{ minHeight: 60, gap: 2, flexWrap: 'wrap' }}
    >
      <ListItemText
        primary={invitation.email}
        secondary={t(invitation.expired ? 'familyInvitationExpired' : 'familyInvitationPending', {
          role: t(`familyRole${invitation.role}`),
        })}
      />
      <Stack direction="row" gap={1}>
        <Button
          size="small"
          onClick={() =>
            void resend({
              familyId,
              email: invitation.email,
              role: invitation.role === 'Admin' ? 'Admin' : 'Member',
              plannedVaults: invitation.plannedVaults,
            })
              .unwrap()
              .then((renewed) =>
                dispatch(copyInvitationPlan(invitation, renewed.id)).catch(() => undefined),
              )
              .then(
                () => setNotice({ key: 'familyInviteSent', severity: 'success' }),
                (error: unknown) =>
                  setNotice({
                    key: isTooManyRequests(error) ? 'inviteTooMany' : 'familyActionFailed',
                    severity: 'warning',
                  }),
              )
          }
        >
          {t('familyInvitationResend')}
        </Button>
        <Button
          size="small"
          onClick={() =>
            void revoke({ familyId, invitationId: invitation.id })
              .unwrap()
              .then(
                () => setNotice({ key: 'familyInvitationRevoked', severity: 'success' }),
                () => setNotice({ key: 'familyActionFailed', severity: 'warning' }),
              )
          }
        >
          {t('familyInvitationCancel')}
        </Button>
      </Stack>
    </ListItem>
  );

  const body = () => {
    if (familyLoading || isLoading)
      return (
        <Box aria-busy="true" aria-label={t('familyLoading')}>
          <Skeleton height={72} />
          <Skeleton height={68} />
        </Box>
      );
    if (familyError || !family) return <Alert severity="warning">{t('familyNotFound')}</Alert>;
    return (
      <Stack spacing={3}>
        <FamilyHeader family={family} tab="members" />
        {reports.length > 0 && (
          <Alert severity="info">
            {t('familyRotatedReports')}
            <Stack component="span" direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>
              {reports.map((report) => (
                <Button
                  key={report.vaultId}
                  size="small"
                  component={Link}
                  to={`/vaults/${report.vaultId}/removed/${report.userId}`}
                >
                  {report.name}
                </Button>
              ))}
            </Stack>
          </Alert>
        )}
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' },
            alignItems: 'start',
          }}
        >
          <Stack spacing={3}>
            <Paper variant="outlined">
              <List disablePadding aria-label={t('familyTabMembers')}>
                {members.map(memberRow)}
              </List>
            </Paper>
            {isAdmin && invitations.length > 0 && (
              <Box component="section" aria-labelledby="family-pending">
                <Typography
                  id="family-pending"
                  component="h3"
                  variant="subtitle2"
                  color="text.secondary"
                  sx={{ mb: 1, px: 0.5 }}
                >
                  {t('familyPendingInvitations')}
                </Typography>
                <Paper variant="outlined">
                  <List disablePadding aria-labelledby="family-pending">
                    {invitations.map(invitationRow)}
                  </List>
                </Paper>
              </Box>
            )}
          </Stack>
          <Paper
            variant="outlined"
            component="section"
            aria-labelledby="family-roles"
            sx={{ p: 2 }}
          >
            <Typography id="family-roles" component="h3" variant="subtitle2" sx={{ mb: 1 }}>
              {t('familyRolesTitle')}
            </Typography>
            <Stack spacing={1.5}>
              {ROLES.map((role) => (
                <Box key={role}>
                  <Typography variant="body2" fontWeight={500}>
                    {t(`familyRole${role}`)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t(`familyRole${role}Text`)}
                  </Typography>
                </Box>
              ))}
              <Typography variant="caption" color="text.secondary">
                {t('familyRolesNote')}
              </Typography>
            </Stack>
          </Paper>
        </Box>
      </Stack>
    );
  };

  const menuMember = menu?.member;
  return (
    <AppPage
      title={family?.name ?? t('screenFamilyMembers')}
      backTo={`/families/${familyId}`}
      primaryAction={
        isAdmin
          ? {
              label: t('familyInvitePeople'),
              icon: <PersonAddAlt1Rounded />,
              to: `/families/${familyId}/invite`,
            }
          : undefined
      }
    >
      <Box sx={{ maxWidth: 1100, mx: 'auto' }}>{body()}</Box>

      <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(undefined)}>
        {menuMember && isAdmin && addableVaults(vaults, familyId, menuMember).length > 0 && (
          <MenuItem
            onClick={() => {
              setAdding(menuMember);
              setMenu(undefined);
            }}
          >
            {t('familyAddToVaults')}
          </MenuItem>
        )}
        {menuMember && canRemoveMember(family?.myRole, viewerId, menuMember) && (
          <MenuItem
            sx={{ color: 'error.main' }}
            onClick={() => {
              setRemoving(menuMember);
              setMenu(undefined);
            }}
          >
            {t('familyRemoveMember')}
          </MenuItem>
        )}
      </Menu>

      <Dialog open={!!removing} onClose={() => setRemoving(undefined)}>
        <DialogTitle>
          {t('familyRemoveTitle', { name: removing ? memberName(removing) : '' })}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {removing && removing.vaultIds.length > 0
              ? t('familyRemoveVaults', {
                  vaults: removing.vaultIds.map(vaultName).join(', '),
                })
              : t('familyRemoveNoVaults')}
          </DialogContentText>
          <DialogContentText sx={{ mt: 1 }}>{t('familyRemoveOwnVaults')}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(undefined)}>{t('cancel')}</Button>
          <Button color="error" variant="contained" onClick={() => void confirmRemove()}>
            {t('familyRemoveMember')}
          </Button>
        </DialogActions>
      </Dialog>

      {adding && (
        <AddToVaultsDialog
          open
          userId={adding.userId}
          name={memberName(adding)}
          vaults={addableVaults(vaults, familyId, adding)}
          onClose={(added) => {
            setAdding(undefined);
            if (added) setNotice({ key: 'familyAddedToVaults', severity: 'success' });
          }}
        />
      )}

      {progress && <RotationProgressDialog itemCount={progress.itemCount} />}
      {question && <RotationQuestionDialog {...question} />}
      <AppSnackbar
        open={!!notice}
        severity={notice?.severity ?? 'success'}
        onClose={() => setNotice(undefined)}
      >
        {notice && t(notice.key, { name: notice.name })}
      </AppSnackbar>
    </AppPage>
  );
};

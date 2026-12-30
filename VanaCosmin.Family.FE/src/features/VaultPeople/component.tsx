import { ErrorOutlineRounded } from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ContactStatusChip, contactStatusOf } from '~/components/ContactStatusChip';
import { PermissionChip } from '~/components/PermissionChip';
import { normalizeGuid } from '~/crypto';
import { type PersonState, usePersonResolver } from '~/hooks/useContacts';
import {
  type AccessChangeProblem,
  accessChangeProblem,
  isVaultOwner,
  needsSecondManager,
  secondManagerCandidate,
} from '~/hooks/useVaultMembers';
import { type MemberIssue, rosterIssues, type VaultSummary } from '~/hooks/useVaultSummaries';
import { formatDateToEULocale } from '~/localization';
import { useVaultMembersQuery, type VaultMemberResponse, type VaultPermissionName } from '~/store';
import { hueFor } from '~/theme';

import { AccessEndDialog } from './AccessEndDialog';

type Props = {
  vault: VaultSummary;
  currentUserId?: string;
  onCancelInvitation?: (member: VaultMemberResponse) => void;
  onRemove?: (member: VaultMemberResponse) => void;
  onChangeAccess?: (
    member: VaultMemberResponse,
    permission: VaultPermissionName,
    expiresAt: string | null,
  ) => void;
};

const PERMISSIONS: VaultPermissionName[] = ['View', 'Edit', 'Manage'];

const ISSUE_TEXT: Record<MemberIssue, string> = {
  notInRoster: 'vaultMemberNotInRoster',
  permissionDiffers: 'vaultMemberPermissionDiffers',
  removed: 'vaultMemberStillListed',
};

const verifyPath = (userId: string, vaultId: string) =>
  `/people/${encodeURIComponent(userId)}/verify?${new URLSearchParams({ returnTo: `/vaults/${vaultId}` }).toString()}`;

function usePeopleStates(
  members: readonly VaultMemberResponse[] | undefined,
  currentUserId?: string,
) {
  const resolve = usePersonResolver({ pin: false });
  const [states, setStates] = useState(() => new Map<string, PersonState>());
  const ids = (members ?? [])
    .map((member) => normalizeGuid(member.userId))
    .filter((id) => !currentUserId || id !== normalizeGuid(currentUserId))
    .join(',');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const userId of ids ? ids.split(',') : []) {
        try {
          const result = await resolve({ userId });
          if (cancelled) return;
          if (result.status === 'found')
            setStates((current) => new Map(current).set(userId, result.person.state));
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  return states;
}

const nameOf = (member: VaultMemberResponse) => member.displayName?.trim() || member.email;

const sameId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

export const VaultPeople = ({
  vault,
  currentUserId,
  onCancelInvitation,
  onChangeAccess,
  onRemove,
}: Props) => {
  const { t } = useTranslation();
  const [endFor, setEndFor] = useState<VaultMemberResponse | null>(null);
  const [problem, setProblem] = useState<AccessChangeProblem>();
  const { data, isLoading, isError, refetch } = useVaultMembersQuery(vault.id);
  const issues = useMemo(
    () => rosterIssues(vault.roster, data ?? [], vault.removed),
    [vault.roster, vault.removed, data],
  );
  const states = usePeopleStates(data, currentUserId);
  const date = (iso: string) =>
    formatDateToEULocale(iso, { day: 'numeric', month: 'short', year: 'numeric' });

  const subtitle = (member: VaultMemberResponse) => {
    const parts: string[] = [];
    if (sameId(member.userId, vault.ownerUserId)) parts.push(t('vaultMemberOwner'));
    if (member.status === 'Invited')
      parts.push(t('vaultMemberWaitingToAccept', { name: nameOf(member) }));
    if (member.status === 'PendingKey') parts.push(t('vaultMemberPendingKey'));
    if (member.expiresAt && !onChangeAccess)
      parts.push(t('vaultMemberUntil', { date: date(member.expiresAt) }));
    if (member.email !== nameOf(member)) parts.unshift(member.email);
    return parts.join(' · ');
  };

  if (isLoading) {
    return (
      <Box aria-busy="true" aria-label={t('vaultPeopleLoading')}>
        <Skeleton height={56} />
        <Skeleton height={56} />
      </Box>
    );
  }

  if (isError || !data) {
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => void refetch()}>
            {t('tryAgain')}
          </Button>
        }
      >
        {t('vaultPeopleLoadFailed')}
      </Alert>
    );
  }

  const change = (
    member: VaultMemberResponse,
    permission: VaultPermissionName,
    expiresAt: string | null,
  ) => {
    const found = accessChangeProblem(
      data,
      vault.roster,
      member.userId,
      permission,
      expiresAt,
      new Date(),
      vault.type === 'Family',
    );
    setProblem(found);
    if (!found) onChangeAccess?.(member, permission, expiresAt);
  };

  const family = vault.type === 'Family';
  const oneManager =
    !!onChangeAccess && vault.type !== 'Personal' && needsSecondManager(data, new Date(), family);
  const nextManager = oneManager ? secondManagerCandidate(data, new Date()) : undefined;

  return (
    <Stack spacing={2}>
      {oneManager && (
        <Alert
          severity="warning"
          data-testid="one-manager-nudge"
          action={
            nextManager ? (
              <Button
                color="inherit"
                size="small"
                onClick={() => change(nextManager, 'Manage', null)}
              >
                {t('vaultMakeManager', { name: nameOf(nextManager) })}
              </Button>
            ) : undefined
          }
        >
          {t(family && !nextManager ? 'familyVaultOneManagerNudge' : 'vaultOneManagerNudge')}
        </Alert>
      )}
      {problem && (
        <Alert severity="error" onClose={() => setProblem(undefined)}>
          {t(problem === 'lastManager' ? 'memberAccessLastManager' : 'memberAccessNotInRoster')}
        </Alert>
      )}
      <Paper variant="outlined">
        <List aria-label={t('vaultPeople')} disablePadding>
          {data.map((member) => {
            const issue = issues.get(member.userId.toLowerCase());
            const you = sameId(member.userId, currentUserId);
            const editable = !!onChangeAccess && !isVaultOwner(vault, member.userId);
            const name = you ? t('vaultMemberYou', { name: nameOf(member) }) : nameOf(member);
            return (
              <ListItem
                key={member.userId}
                data-issue={issue}
                sx={(theme) => ({
                  minHeight: 64,
                  flexWrap: 'wrap',
                  ...(issue && { bgcolor: theme.palette.tint.error50 }),
                })}
                secondaryAction={
                  <Stack direction="row" alignItems="center" gap={1}>
                    {member.status === 'Invited' && onCancelInvitation && !you && (
                      <Button size="small" onClick={() => onCancelInvitation(member)}>
                        {t('vaultCancelInvitation')}
                      </Button>
                    )}
                    {!editable && (
                      <PermissionChip
                        permission={member.permission.toLowerCase() as 'view' | 'edit' | 'manage'}
                      />
                    )}
                  </Stack>
                }
              >
                <ListItemAvatar>
                  <Avatar aria-hidden="true" sx={{ bgcolor: `hues.${hueFor(member.userId)}` }}>
                    {nameOf(member).charAt(0).toLocaleUpperCase()}
                  </Avatar>
                </ListItemAvatar>
                <ListItemText
                  primary={name}
                  secondary={
                    <>
                      {subtitle(member)}
                      {!you && states.get(normalizeGuid(member.userId)) && (
                        <Box
                          component="span"
                          sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}
                        >
                          <ContactStatusChip
                            status={contactStatusOf(states.get(normalizeGuid(member.userId))!)}
                          />
                          <Link to={verifyPath(member.userId, vault.id)}>
                            {t('vaultCompareFingerprint')}
                          </Link>
                        </Box>
                      )}
                      {issue && (
                        <Typography
                          component="span"
                          variant="body2"
                          color="error"
                          sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25 }}
                        >
                          <ErrorOutlineRounded aria-hidden="true" sx={{ fontSize: 16 }} />
                          {t(ISSUE_TEXT[issue])}
                        </Typography>
                      )}
                    </>
                  }
                  slotProps={{ secondary: { component: 'div' } }}
                  sx={{
                    pr: member.status === 'Invited' && onCancelInvitation ? 12 : editable ? 0 : 12,
                  }}
                />
                {editable && (
                  <Stack
                    direction="row"
                    alignItems="center"
                    gap={1}
                    sx={{ width: '100%', pl: 7, pb: 1 }}
                  >
                    <Select
                      size="small"
                      value={member.permission}
                      onChange={(event) => change(member, event.target.value, member.expiresAt)}
                      inputProps={{
                        'aria-label': t('vaultMemberPermissionOf', { name: nameOf(member) }),
                      }}
                    >
                      {PERMISSIONS.map((permission) => (
                        <MenuItem key={permission} value={permission}>
                          {t(`permission${permission}`)}
                        </MenuItem>
                      ))}
                    </Select>
                    {onRemove && !you && member.status !== 'Invited' && (
                      <Button size="small" color="error" onClick={() => onRemove(member)}>
                        {t('vaultRemoveMember')}
                      </Button>
                    )}
                    <Button size="small" onClick={() => setEndFor(member)}>
                      {member.expiresAt
                        ? t('vaultMemberUntil', { date: date(member.expiresAt) })
                        : t('vaultMemberNoEnd')}
                    </Button>
                  </Stack>
                )}
              </ListItem>
            );
          })}
        </List>
      </Paper>
      <Alert severity="info">
        {t('vaultPeopleInfo', { name: vault.name ?? t('vaultUnnamed') })}
      </Alert>
      {endFor && onChangeAccess && (
        <AccessEndDialog
          name={nameOf(endFor)}
          onCancel={() => setEndFor(null)}
          onConfirm={(expiresAt) => {
            change(endFor, endFor.permission, expiresAt);
            setEndFor(null);
          }}
        />
      )}
    </Stack>
  );
};

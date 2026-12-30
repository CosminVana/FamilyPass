import {
  AddRounded,
  DeleteForeverRounded,
  EditRounded,
  LogoutRounded,
  MoreVertRounded,
  PersonAddAltRounded,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  Link as MuiLink,
  ListItemIcon,
  Menu,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { EmptyState } from '~/components/EmptyState';
import { PermissionChip } from '~/components/PermissionChip';
import { SettingRow } from '~/components/SettingRow';
import { VaultTile } from '~/components/VaultTile';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { ItemList } from '~/features/ItemList';
import {
  type BrokenItem,
  type DecryptedItem,
  useAllDecryptedItems,
  type VaultItem,
} from '~/features/VaultData';
import { DeleteVaultDialog, RenameVaultDialog } from '~/features/VaultForm';
import { isPendingProblem, SealedKeyActions, VaultProblemAlert } from '~/features/VaultIntegrity';
import { HandOverDialog, VaultPeople } from '~/features/VaultPeople';
import {
  DamagedVaultDialog,
  FinishRemovalDialog,
  previewRemoval,
  type RemovalPreview,
  type RotationLimits,
  type RotationOutcome,
  RotationProgressDialog,
  RotationQuestionDialog,
  rotationStopText,
  saveRemovalReport,
  useVaultRotation,
  type VaultDamage,
} from '~/features/VaultRotation';
import { familyCandidates } from '~/hooks/useFamilies';
import { useFolders } from '~/hooks/useFolders';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultActions } from '~/hooks/useVaultActions';
import {
  isOnlyManager,
  isVaultOwner,
  type MemberActionResult,
  recordDepartures,
  useVaultMemberActions,
} from '~/hooks/useVaultMembers';
import {
  missingFromServer,
  peopleLosingAccess,
  useVaultSummaries,
  type VaultSummary,
} from '~/hooks/useVaultSummaries';
import {
  api,
  useAppDispatch,
  useFamilyMembersQuery,
  useFamilyQuery,
  useVaultMembersQuery,
  type VaultMemberResponse,
} from '~/store';

const isOk = (item: DecryptedItem): item is VaultItem => item.status === 'ok';
const isDamaged = (item: DecryptedItem): item is BrokenItem => item.status === 'failed';

const noticeKey = (state: unknown) =>
  state && typeof state === 'object' && 'notice' in state && typeof state.notice === 'string'
    ? state.notice
    : undefined;

const MEMBER_RESULT: Record<MemberActionResult, string> = {
  done: 'invitationCancelled',
  locked: 'vaultActionLocked',
  forbidden: 'vaultActionForbidden',
  conflict: 'vaultActionConflict',
  invalid: 'vaultActionFailed',
  tooMany: 'vaultActionTooMany',
  failed: 'vaultActionFailed',
};

const ACCESS_RESULT: Record<MemberActionResult, string> = {
  ...MEMBER_RESULT,
  done: 'memberAccessChanged',
  invalid: 'memberAccessInvalid',
};

const REMOVE_RESULT: Record<MemberActionResult, string> = {
  ...MEMBER_RESULT,
  done: 'vaultMemberRemoved',
  invalid: 'vaultRemoveInvalid',
};

const LEAVE_RESULT: Record<MemberActionResult, string> = {
  ...MEMBER_RESULT,
  done: 'vaultLeft',
  invalid: 'vaultLeaveInvalid',
};

const rotationNotice = (outcome: Exclude<RotationOutcome, { result: 'done' }>) =>
  outcome.result === 'stopped'
    ? { key: rotationStopText(outcome.reason), name: outcome.name }
    : {
        key:
          outcome.result === 'unconfirmed' ? 'rotationUnconfirmed' : MEMBER_RESULT[outcome.result],
      };

const SUCCESS_NOTICES = new Set([
  'inviteSent',
  'invitationCancelled',
  'memberAccessChanged',
  'vaultMemberRemoved',
  'vaultRotated',
]);

const TYPE_LABEL: Record<VaultSummary['type'], string> = {
  Personal: 'vaultTypePersonal',
  Shared: 'vaultTypeShared',
  Family: 'vaultTypeFamily',
};

export const Vault = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const wide = useMediaQuery(theme.breakpoints.up('lg'));
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { vaultId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const unlocked = useKeyRingUnlocked();
  const currentUserId = unlocked ? keyRing.userId : undefined;
  const { vaults, blocked, isLoading } = useVaultSummaries();
  const data = useAllDecryptedItems();
  const { rename, remove, handOver } = useVaultActions();
  const { changeAccess, removeMember, leave } = useVaultMemberActions();
  const { rotate, progress, question } = useVaultRotation();
  const [removing, setRemoving] = useState<VaultMemberResponse>();
  const [leaving, setLeaving] = useState(false);
  const [finishing, setFinishing] = useState<RemovalPreview>();
  const [preparing, setPreparing] = useState(false);
  const [damage, setDamage] = useState<VaultDamage>();
  const [noticeName, setNoticeName] = useState<string>();
  const location = useLocation();
  const [notice, setNotice] = useState(() => noticeKey(location.state as unknown));

  useEffect(() => {
    void dispatch(
      api.endpoints.vaults.initiate(undefined, { subscribe: false, forceRefetch: true }),
    );
  }, [dispatch]);
  const [tab, setTab] = useState<'items' | 'people'>('items');
  const [query, setQuery] = useState('');
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<'rename' | 'delete'>();

  const vault = [...vaults, ...blocked].find(
    (candidate) => candidate.id.toLowerCase() === vaultId.toLowerCase(),
  );
  const { folders } = useFolders(vault && !vault.problem ? [vault.id] : []);
  const familyId =
    vault?.type === 'Family' && !vault.problem ? (vault.ownerFamilyId ?? undefined) : undefined;
  const { data: family } = useFamilyQuery(familyId ?? '', { skip: !familyId });
  const { data: familyMembers } = useFamilyMembersQuery(familyId ?? '', {
    skip: !familyId || vault?.permission !== 'Manage',
  });
  const { data: vaultMembers, isFetching: membersFetching } = useVaultMembersQuery(
    vault?.id ?? '',
    {
      skip: !vault || !!vault.problem || vault.type === 'Personal',
      refetchOnMountOrArgChange: true,
    },
  );
  const departedVaultId =
    vault &&
    !vault.problem &&
    vault.permission === 'Manage' &&
    vaultMembers &&
    !membersFetching &&
    missingFromServer(vault.roster, vaultMembers).length > 0
      ? vault.id
      : undefined;
  useEffect(() => {
    if (departedVaultId) void dispatch(recordDepartures(departedVaultId));
  }, [dispatch, departedVaultId]);
  const folderFilter = folders.find((folder) => folder.id === searchParams.get('folder'))?.id;
  const setFolderFilter = (folderId: string | undefined) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (folderId) next.set('folder', folderId);
        else next.delete('folder');
        return next;
      },
      { replace: true },
    );

  if (isLoading) {
    return (
      <AppPage title={t('screenVault')} backTo="/vaults">
        <Box aria-busy="true" aria-label={t('vaultLoading')}>
          <Skeleton height={80} />
          <Skeleton height={56} />
        </Box>
      </AppPage>
    );
  }

  if (!vault) {
    return (
      <AppPage title={t('screenVault')} backTo="/vaults">
        <EmptyState
          title={t('vaultNotFoundTitle')}
          description={t('vaultNotFoundText')}
          actions={
            <Button component={Link} to="/vaults" variant="outlined">
              {t('vaultBackToList')}
            </Button>
          }
        />
      </AppPage>
    );
  }

  if (vault.problem) {
    return (
      <AppPage
        title={t(isPendingProblem(vault.problem) ? 'vaultPendingName' : 'vaultBlockedName')}
        backTo="/vaults"
      >
        <Stack sx={{ maxWidth: 720, mx: 'auto' }} gap={2}>
          <VaultProblemAlert problem={vault.problem} />
          <SealedKeyActions vaultId={vault.id} />
        </Stack>
      </AppPage>
    );
  }

  const name = vault.name ?? t('vaultUnnamed');
  const canEdit = vault.permission !== 'View';
  const canManage = vault.permission === 'Manage';
  const shareable = vault.type !== 'Personal';
  const mine = data.items.filter((item) => item.vaultId === vault.id);
  const readable = mine.filter(isOk);
  const damaged = mine.filter(isDamaged);
  const itemCount = data.isLoading ? undefined : mine.length;
  const isOwner = isVaultOwner(vault, currentUserId);

  const items = (
    <ItemList
      items={readable}
      damaged={damaged.map((item) => ({ ...item, folderId: item.source.folderId }))}
      vaults={[vault]}
      vaultFilter={vault.id}
      onVaultFilterChange={() => undefined}
      hideVaultFilter
      folders={folders}
      folderFilter={folderFilter}
      onFolderFilterChange={setFolderFilter}
      folderFilterMenu
      query={query}
      onQueryChange={setQuery}
      isLoading={data.isLoading}
      itemTo={(id) => `/items/${id}?vault=${vault.id}`}
      newItemTo={`/items/new?vault=${vault.id}`}
    />
  );

  const nameOf = (member: VaultMemberResponse) => member.displayName?.trim() || member.email;
  const leaveBlocked =
    !!familyId && !!currentUserId && isOnlyManager(vaultMembers ?? [], currentUserId, new Date());
  const leaveDescription = leaveBlocked
    ? 'familyVaultLeaveBlocked'
    : isOwner
      ? 'vaultLeaveOwnerDescription'
      : 'vaultLeaveDescription';
  const candidates =
    familyId && canManage && familyMembers && vaultMembers
      ? familyCandidates(
          familyMembers,
          vaultMembers.map((member) => member.userId),
          currentUserId,
        )
      : [];

  const removalPending =
    vault.rotationPending ||
    (!!vaultMembers &&
      !membersFetching &&
      peopleLosingAccess(vault, vaultMembers, new Date()).length > 0);

  const showStop = (outcome: Exclude<RotationOutcome, { result: 'done' }>) => {
    if (outcome.result === 'stopped' && outcome.damage) {
      setDamage(outcome.damage);
      return;
    }
    const message = rotationNotice(outcome);
    setNoticeName(message.name);
    setNotice(message.key);
  };

  const askToFinish = async () => {
    setPreparing(true);
    const preview = await dispatch(previewRemoval(vault));
    setPreparing(false);
    if (preview.result === 'ready') setFinishing(preview.preview);
    else showStop(preview);
  };

  const finishRemoval = async (limits: RotationLimits, removed?: VaultMemberResponse) => {
    const outcome = await rotate(vault.id, limits);
    if (outcome.result === 'done') {
      if (removed?.status === 'Active') {
        saveRemovalReport(vault.id, removed.userId, {
          name: nameOf(removed),
          items: outcome.report,
        });
        void navigate(`/vaults/${vault.id}/removed/${removed.userId}`);
      } else {
        setNotice(
          removed
            ? removed.status === 'Invited'
              ? 'invitationCancelled'
              : 'vaultMemberRemoved'
            : 'vaultRotated',
        );
      }
      return;
    }
    showStop(outcome);
  };

  const confirmFinish = () => {
    const preview = finishing;
    setFinishing(undefined);
    if (!preview) return;
    void finishRemoval({
      removed: preview.losing.map((person) => person.userId),
      confirmed: preview.receiving.map((person) => person.userId),
    });
  };

  const removePerson = async (member: VaultMemberResponse) => {
    const result = await removeMember(vault, member);
    if (result === 'done') await finishRemoval({ removed: [member.userId] }, member);
    else setNotice(REMOVE_RESULT[result]);
  };

  const confirmRemove = async () => {
    const member = removing;
    setRemoving(undefined);
    if (member) await removePerson(member);
  };

  const confirmLeave = async (newOwnerUserId?: string) => {
    setLeaving(false);
    const result = newOwnerUserId ? await handOver(vault, newOwnerUserId) : await leave(vault.id);
    if (result === 'done') {
      void navigate('/vaults', { replace: true, state: { notice: 'vaultLeft' } });
      return;
    }
    setNotice(LEAVE_RESULT[result]);
  };

  const people = (
    <Stack spacing={3}>
      {candidates.length > 0 && (
        <Box component="section" aria-labelledby="vault-family-candidates-heading">
          <Typography
            id="vault-family-candidates-heading"
            component="h2"
            variant="subtitle2"
            color="text.secondary"
            sx={{ mb: 1, px: 0.5 }}
          >
            {t('familyVaultAddFromFamily', { name: family?.name ?? '' })}
          </Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            {candidates.map((candidate) => (
              <Chip
                key={candidate.userId}
                variant="outlined"
                icon={<PersonAddAltRounded />}
                label={candidate.name}
                component={Link}
                to={`/vaults/${vault.id}/invite?person=${encodeURIComponent(candidate.userId)}`}
                clickable
              />
            ))}
          </Stack>
        </Box>
      )}
      <VaultPeople
        vault={vault}
        currentUserId={currentUserId}
        onCancelInvitation={canManage ? (member) => void removePerson(member) : undefined}
        onRemove={canManage && shareable ? (member) => setRemoving(member) : undefined}
        onChangeAccess={
          canManage && shareable
            ? (member, permission, expiresAt) =>
                void changeAccess(vault, member.userId, permission, expiresAt).then((result) =>
                  setNotice(ACCESS_RESULT[result]),
                )
            : undefined
        }
      />
      {shareable && (
        <Box component="section" aria-labelledby="vault-settings-heading">
          <Typography
            id="vault-settings-heading"
            component="h2"
            variant="subtitle2"
            color="text.secondary"
            sx={{ mb: 1, px: 0.5 }}
          >
            {t('vaultSettingsHeading')}
          </Typography>
          <Paper variant="outlined">
            <SettingRow
              icon={<LogoutRounded />}
              title={t('vaultLeaveTitle')}
              description={t(leaveDescription)}
              action={
                <Button
                  variant="outlined"
                  size="small"
                  disabled={leaveBlocked}
                  onClick={() => setLeaving(true)}
                >
                  {t('vaultLeave')}
                </Button>
              }
            />
            {canManage && (
              <SettingRow
                danger
                icon={<DeleteForeverRounded />}
                title={t('vaultDeleteTitle')}
                description={
                  itemCount === undefined
                    ? t('vaultDeleteDescription')
                    : t('vaultDeleteDescriptionCount', { count: itemCount })
                }
                action={
                  <Button
                    variant="outlined"
                    color="error"
                    size="small"
                    onClick={() => setDialog('delete')}
                  >
                    {t('delete')}
                  </Button>
                }
              />
            )}
          </Paper>
        </Box>
      )}
    </Stack>
  );

  const heading = (id: string, label: string) => (
    <Typography id={id} component="h2" variant="h6" sx={{ mb: 1.5 }}>
      {label}
    </Typography>
  );

  return (
    <AppPage
      title={name}
      backTo="/vaults"
      actions={
        canManage ? (
          <>
            <Tooltip title={t('vaultActions')}>
              <IconButton
                aria-label={t('vaultActions')}
                aria-haspopup="menu"
                onClick={(event) => setMenuAnchor(event.currentTarget)}
              >
                <MoreVertRounded />
              </IconButton>
            </Tooltip>
            <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
              <MenuItem
                onClick={() => {
                  setMenuAnchor(null);
                  setDialog('rename');
                }}
              >
                <ListItemIcon>
                  <EditRounded fontSize="small" />
                </ListItemIcon>
                {t('vaultRename')}
              </MenuItem>
              {shareable && (
                <MenuItem
                  onClick={() => {
                    setMenuAnchor(null);
                    setDialog('delete');
                  }}
                  sx={{ color: 'error.main' }}
                >
                  <ListItemIcon sx={{ color: 'inherit' }}>
                    <DeleteForeverRounded fontSize="small" />
                  </ListItemIcon>
                  {t('vaultDeleteTitle')}
                </MenuItem>
              )}
            </Menu>
          </>
        ) : undefined
      }
    >
      <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
        {removalPending && (
          <Alert
            severity="warning"
            sx={{ mb: 2 }}
            action={
              canManage ? (
                <Button
                  color="inherit"
                  size="small"
                  disabled={preparing}
                  onClick={() => void askToFinish()}
                >
                  {t('rotationFinish')}
                </Button>
              ) : undefined
            }
          >
            {t(canManage ? 'rotationPendingManager' : 'rotationPendingMember')}
          </Alert>
        )}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          gap={2}
          sx={{ mb: 3 }}
        >
          <VaultTile hue={vault.hue} icon={vault.icon} size="lg" />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h2" variant="h5" noWrap>
              {name}
            </Typography>
            <Stack
              direction="row"
              alignItems="center"
              gap={1.5}
              flexWrap="wrap"
              sx={{ color: 'text.secondary' }}
            >
              <Typography variant="body2">{t(TYPE_LABEL[vault.type])}</Typography>
              {family && (
                <MuiLink
                  component={Link}
                  to={`/families/${family.id}`}
                  variant="body2"
                  color="inherit"
                >
                  {t('familyVaultOf', { name: family.name })}
                </MuiLink>
              )}
              {isOwner && <Typography variant="body2">{t('vaultOwnerYou')}</Typography>}
              {itemCount !== undefined && (
                <Typography variant="body2">
                  {t('vaultItemsCount', { count: itemCount })}
                </Typography>
              )}
              <PermissionChip
                permission={vault.permission.toLowerCase() as 'view' | 'edit' | 'manage'}
              />
            </Stack>
          </Box>
          <Stack direction="row" gap={1}>
            {canEdit && (
              <Button
                variant="outlined"
                startIcon={<AddRounded />}
                component={Link}
                to={`/items/new?vault=${vault.id}`}
              >
                {t('screenNewItem')}
              </Button>
            )}
            {canManage && shareable && (
              <Button
                variant="contained"
                startIcon={<PersonAddAltRounded />}
                component={Link}
                to={`/vaults/${vault.id}/invite`}
              >
                {t('screenVaultInvite')}
              </Button>
            )}
          </Stack>
        </Stack>

        {wide ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)',
              gap: 3,
              alignItems: 'start',
            }}
          >
            <Box component="section" aria-labelledby="vault-items-heading">
              {heading('vault-items-heading', t('vaultItemsHeading'))}
              {items}
            </Box>
            <Box component="section" aria-labelledby="vault-people-heading">
              {heading('vault-people-heading', t('vaultPeople'))}
              {people}
            </Box>
          </Box>
        ) : (
          <>
            <Tabs
              value={tab}
              onChange={(_event, value: 'items' | 'people') => setTab(value)}
              variant="fullWidth"
              sx={{ mb: 2 }}
            >
              <Tab
                value="items"
                label={t('vaultItemsHeading')}
                id="vault-tab-items"
                aria-controls="vault-panel-items"
              />
              <Tab
                value="people"
                label={t('vaultPeopleTab', { count: vault.memberCount })}
                id="vault-tab-people"
                aria-controls="vault-panel-people"
              />
            </Tabs>
            <Box role="tabpanel" id={`vault-panel-${tab}`} aria-labelledby={`vault-tab-${tab}`}>
              {tab === 'items' ? items : people}
            </Box>
          </>
        )}
      </Box>

      <AppSnackbar
        open={!!notice}
        severity={notice && SUCCESS_NOTICES.has(notice) ? 'success' : 'error'}
        onClose={() => {
          setNotice(undefined);
          setNoticeName(undefined);
        }}
      >
        {notice && t(notice, { name: noticeName })}
      </AppSnackbar>
      {progress && <RotationProgressDialog itemCount={progress.itemCount} />}
      {question && <RotationQuestionDialog {...question} />}
      {damage && <DamagedVaultDialog damage={damage} onClose={() => setDamage(undefined)} />}
      {finishing && (
        <FinishRemovalDialog
          preview={finishing}
          onCancel={() => setFinishing(undefined)}
          onConfirm={confirmFinish}
        />
      )}
      {removing && (
        <ConfirmationDialog
          open
          confirmBtnColor="error"
          confirmBtnLabel={t('vaultRemoveMember')}
          onCancel={() => setRemoving(undefined)}
          onConfirm={() => void confirmRemove()}
        >
          {t('vaultRemoveConfirm', { name: nameOf(removing) })}
        </ConfirmationDialog>
      )}
      {leaving && isOwner && (
        <HandOverDialog
          vault={vault}
          onCancel={() => setLeaving(false)}
          onConfirm={(newOwnerUserId) => void confirmLeave(newOwnerUserId)}
        />
      )}
      {leaving && !isOwner && (
        <ConfirmationDialog
          open
          confirmBtnColor="error"
          confirmBtnLabel={t('vaultLeave')}
          onCancel={() => setLeaving(false)}
          onConfirm={() => void confirmLeave()}
        >
          {t('vaultLeaveConfirm', { name })}
        </ConfirmationDialog>
      )}
      {dialog === 'rename' && (
        <RenameVaultDialog
          vault={vault}
          onClose={() => setDialog(undefined)}
          onSubmit={(details) => rename(vault, details)}
        />
      )}
      {dialog === 'delete' && (
        <DeleteVaultDialog
          name={vault.name}
          itemCount={itemCount}
          onClose={() => setDialog(undefined)}
          onConfirm={async () => {
            const result = await remove(vault.id);
            if (result === 'done') {
              void navigate('/vaults', { replace: true, state: { notice: 'vaultDeleted' } });
            }
            return result;
          }}
        />
      )}
    </AppPage>
  );
};

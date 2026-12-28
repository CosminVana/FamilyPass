import { Alert, Box, Button, Skeleton } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { VaultInvite as InviteForm } from '~/features/VaultInvite';
import { canCreateFamilyVault, familyCandidates, waitingInvitees } from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultMemberActions } from '~/hooks/useVaultMembers';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import {
  useFamilyInvitationsQuery,
  useFamilyMembersQuery,
  useFamilyQuery,
  useVaultMembersQuery,
} from '~/store';

export const VaultInvite = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { vaultId = '' } = useParams();
  const { vaults, isLoading } = useVaultSummaries();
  const { invite } = useVaultMemberActions();
  const vault = vaults.find((candidate) => candidate.id.toLowerCase() === vaultId.toLowerCase());
  const members = useVaultMembersQuery(vault?.id ?? '', { skip: !vault });
  const [searchParams] = useSearchParams();
  const unlocked = useKeyRingUnlocked();
  const familyId = vault?.type === 'Family' ? (vault.ownerFamilyId ?? undefined) : undefined;
  const family = useFamilyQuery(familyId ?? '', { skip: !familyId });
  const familyMembers = useFamilyMembersQuery(familyId ?? '', { skip: !familyId });
  const familyInvitations = useFamilyInvitationsQuery(familyId ?? '', {
    skip: !familyId || !canCreateFamilyVault(family.data?.myRole),
  });
  const back = `/vaults/${vaultId}`;

  const page = (content: React.ReactNode) => (
    <AppPage title={t('screenVaultInvite')} backTo={back}>
      <Box sx={{ maxWidth: 680, mx: 'auto' }}>{content}</Box>
    </AppPage>
  );

  if (isLoading || (vault && members.isLoading) || (familyId && familyMembers.isLoading)) {
    return page(
      <Box aria-busy="true" aria-label={t('vaultLoading')}>
        <Skeleton height={56} />
        <Skeleton height={120} />
      </Box>,
    );
  }

  if (!vault || vault.type === 'Personal' || vault.permission !== 'Manage') {
    return page(
      <EmptyState
        title={t('inviteUnavailableTitle')}
        description={t(
          vault?.type === 'Personal' ? 'inviteUnavailablePersonal' : 'inviteUnavailableText',
        )}
        actions={
          <Button component={Link} to={vault ? back : '/vaults'} variant="outlined">
            {t('vaultBackToList')}
          </Button>
        }
      />,
    );
  }

  if (members.isError || !members.data || (familyId && !familyMembers.data)) {
    return page(
      <Alert
        severity="error"
        action={
          <Button
            color="inherit"
            size="small"
            onClick={() => {
              void members.refetch();
              if (familyId) void familyMembers.refetch();
            }}
          >
            {t('tryAgain')}
          </Button>
        }
      >
        {t('vaultPeopleLoadFailed')}
      </Alert>,
    );
  }

  return page(
    <InviteForm
      members={members.data}
      returnTo={`/vaults/${vault.id}/invite`}
      onCancel={() => void navigate(back)}
      candidates={
        familyId
          ? familyCandidates(
              familyMembers.data ?? [],
              members.data.map((member) => member.userId),
              unlocked ? keyRing.userId : undefined,
            )
          : undefined
      }
      waiting={familyId ? waitingInvitees(familyInvitations.data ?? []) : undefined}
      initialUserId={searchParams.get('person') ?? undefined}
      onInvite={async (person, permission, expiresAt) => {
        const outcome = await invite(vault, person, permission, expiresAt);
        if (outcome.result === 'done') {
          void navigate(back, { state: { notice: 'inviteSent' } });
          return 'done';
        }
        return outcome.result;
      }}
    />,
  );
};

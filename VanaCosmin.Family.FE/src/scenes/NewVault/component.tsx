import { Alert, Box, Button, Paper, Skeleton } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { keyRing } from '~/crypto';
import { AppPage } from '~/features/AppShell';
import { type NewVaultPeople, VaultForm } from '~/features/VaultForm';
import { canCreateFamilyVault, familyCandidates } from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { RETURN_TO_PARAM, safeReturnTo } from '~/hooks/useReturnTo';
import { useVaultActions, type VaultDetails } from '~/hooks/useVaultActions';
import { accessEndDate, type InviteTarget, useVaultMemberActions } from '~/hooks/useVaultMembers';
import { useFamilyMembersQuery, useFamilyQuery } from '~/store';

export const NewVault = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { create } = useVaultActions();
  const { invite } = useVaultMemberActions();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get(RETURN_TO_PARAM);
  const familyId = searchParams.get('family') ?? undefined;
  const family = useFamilyQuery(familyId ?? '', { skip: !familyId });
  const familyMembers = useFamilyMembersQuery(familyId ?? '', { skip: !familyId });
  const unlocked = useKeyRingUnlocked();
  const back = familyId
    ? `/families/${encodeURIComponent(familyId)}`
    : returnTo
      ? safeReturnTo(returnTo)
      : '/vaults';

  const submit = async (details: VaultDetails, picked: NewVaultPeople) => {
    const outcome = await create(details, familyId);
    if (outcome.result !== 'done') return outcome.result;

    let target: InviteTarget = {
      id: outcome.vaultId,
      type: familyId ? 'Family' : 'Shared',
      currentKeyVersion: 1,
      rosterVersion: 1,
      roster: outcome.roster,
      removed: [],
      history: outcome.history,
    };
    const expiresAt = accessEndDate(picked.accessEnd, new Date());
    let failed = 0;
    for (const person of picked.people) {
      const sent = await invite(target, person, picked.permission, expiresAt);
      if (sent.result === 'done') {
        target = {
          ...target,
          rosterVersion: target.rosterVersion + 1,
          roster: sent.roster,
          history: sent.history,
        };
      } else {
        failed += 1;
      }
    }

    const next =
      returnTo && !familyId
        ? `${back}${back.includes('?') ? '&' : '?'}target=${encodeURIComponent(outcome.vaultId)}`
        : `/vaults/${outcome.vaultId}`;
    void navigate(next, {
      replace: true,
      state: failed > 0 ? { notice: 'vaultInvitesFailed' } : undefined,
    });
    return 'done';
  };

  const form = () => {
    if (!familyId) return <VaultForm onSubmit={submit} cancelTo={back} />;
    if (family.isLoading || familyMembers.isLoading)
      return (
        <Box aria-busy="true" aria-label={t('familyLoading')}>
          <Skeleton height={56} />
          <Skeleton height={120} />
        </Box>
      );
    if (!family.data || !canCreateFamilyVault(family.data.myRole))
      return (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" component={Link} to={back}>
              {t('familyBack')}
            </Button>
          }
        >
          {t(family.data ? 'familyVaultNotAllowed' : 'familyNotFound')}
        </Alert>
      );
    return (
      <VaultForm
        onSubmit={submit}
        cancelTo={back}
        candidates={familyCandidates(
          familyMembers.data ?? [],
          [],
          unlocked ? keyRing.userId : undefined,
        )}
      />
    );
  };

  return (
    <AppPage
      title={
        familyId
          ? t('screenNewFamilyVault', { name: family.data?.name ?? '' })
          : t('screenNewVault')
      }
      backTo={back}
    >
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          {form()}
        </Paper>
      </Box>
    </AppPage>
  );
};

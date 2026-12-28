import { FingerprintRounded } from '@mui/icons-material';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { normalizeGuid } from '~/crypto';
import { personName } from '~/features/Contacts';
import type { ResolvedPerson } from '~/hooks/useContacts';
import { approveGrant, checkGrant, useGrantOutcomes } from '~/hooks/useVaultMembers';
import { useAppDispatch, useVaultsQuery, type VaultResponse } from '~/store';

const verifyPath = (userId: string, vaultId: string) =>
  `/people/${encodeURIComponent(userId)}/verify?${new URLSearchParams({ returnTo: `/vaults/${vaultId}` }).toString()}`;

export const SealedKeyActions = ({ vaultId }: { vaultId: string }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { data } = useVaultsQuery();
  const outcome = useGrantOutcomes().get(normalizeGuid(vaultId));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const vault = data?.find((candidate) => normalizeGuid(candidate.id) === normalizeGuid(vaultId));

  if (!vault || !outcome || outcome.sealed !== vault.membership.encryptedVaultKey) return null;
  const { result } = outcome;

  if (result.status === 'failed') {
    const retry = async () => {
      setBusy(true);
      await dispatch(checkGrant(vault));
      setBusy(false);
    };
    return (
      <Button variant="outlined" disabled={busy} onClick={() => void retry()}>
        {t('tryAgain')}
      </Button>
    );
  }

  if (result.status === 'refused' && result.reason === 'granterKeysChanged' && result.granter)
    return (
      <Button
        variant="contained"
        component={Link}
        to={verifyPath(result.granter.userId, vaultId)}
        startIcon={<FingerprintRounded />}
      >
        {t('grantCompare')}
      </Button>
    );

  if (result.status !== 'needsApproval') return null;
  const { granter, reason } = result;

  const accept = async (from: VaultResponse, person: ResolvedPerson) => {
    setBusy(true);
    setFailed(false);
    try {
      await dispatch(approveGrant(from, person));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const name = personName(granter, t('personUnknown'));
  const who = granter.email && granter.email !== name ? `${name} (${granter.email})` : name;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack gap={2}>
        <Typography>
          {t(reason === 'newPerson' ? 'grantFromNewPerson' : 'grantFromUnknownManager', { who })}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('grantCompareHint')}
        </Typography>
        {failed && <Alert severity="error">{t('grantAcceptFailed')}</Alert>}
        <Stack direction={{ xs: 'column-reverse', sm: 'row' }} justifyContent="flex-end" gap={1.5}>
          <Button component={Link} to="/vaults">
            {t('grantNotNow')}
          </Button>
          <Button variant="outlined" disabled={busy} onClick={() => void accept(vault, granter)}>
            {t('grantAccept')}
          </Button>
          {granter.state !== 'verifiedMatch' && (
            <Button
              variant="contained"
              component={Link}
              to={verifyPath(granter.userId, vaultId)}
              startIcon={<FingerprintRounded />}
            >
              {t('grantCompare')}
            </Button>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
};

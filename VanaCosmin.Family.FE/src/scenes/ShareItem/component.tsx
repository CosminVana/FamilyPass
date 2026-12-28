import { AddRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Paper,
  Radio,
  RadioGroup,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import { VaultTile } from '~/components/VaultTile';
import { AppPage } from '~/features/AppShell';
import { useAllDecryptedItems, type VaultItem } from '~/features/VaultData';
import { shareModeFor, type ShareResult, shareTargets, useItemShare } from '~/hooks/useItemShare';
import { returnToSearch } from '~/hooks/useReturnTo';
import { useVaultsQuery } from '~/store';

const RESULT_TEXT: Record<Exclude<ShareResult, 'done'>, string> = {
  locked: 'shareLocked',
  forbidden: 'shareForbidden',
  conflict: 'shareConflict',
  tooLarge: 'shareTooLarge',
  invalid: 'shareFailed',
  failed: 'shareFailed',
};

export const ShareItem = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { itemId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const data = useAllDecryptedItems();
  const { data: rawVaults } = useVaultsQuery();
  const { move, copy } = useItemShare();
  const [picked, setPicked] = useState<string | undefined>(
    () => searchParams.get('target') ?? undefined,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const item = data.items.find(
    (candidate): candidate is VaultItem =>
      candidate.status === 'ok' && candidate.id.toLowerCase() === itemId.toLowerCase(),
  );
  const source = item && data.vaults.find((vault) => vault.id === item.vaultId);
  const mode = searchParams.get('copy') ? 'copy' : shareModeFor(source);
  const back = `/items/${itemId}`;
  const title = t(mode === 'move' ? 'screenShareItem' : 'shareCopyTitle');

  const page = (content: React.ReactNode) => (
    <AppPage title={title} backTo={back}>
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>{content}</Box>
    </AppPage>
  );

  if (data.isLoading) {
    return page(
      <Box aria-busy="true" aria-label={t('shareLoading')}>
        <Skeleton height={64} />
        <Skeleton height={64} />
      </Box>,
    );
  }

  if (!item || !source) {
    return page(
      <EmptyState
        title={t('shareItemMissingTitle')}
        description={t('shareItemMissingText')}
        actions={
          <Button component={Link} to="/items" variant="outlined">
            {t('shareBackToItems')}
          </Button>
        }
      />,
    );
  }

  const targets = shareTargets(data.vaults, item.vaultId);
  const target = targets.find((vault) => vault.id === picked);
  const rawTarget = rawVaults?.find((vault) => vault.id === target?.id);

  const submit = async () => {
    if (!rawTarget) return;
    setBusy(true);
    setError(undefined);
    if (mode === 'move') {
      const result = await move(item, rawTarget);
      setBusy(false);
      if (result === 'done') {
        void navigate(`/items/${item.id}?vault=${rawTarget.id}`, { replace: true });
        return;
      }
      setError(RESULT_TEXT[result]);
      return;
    }
    const outcome = await copy(item, rawTarget);
    setBusy(false);
    if (outcome.result === 'done') {
      void navigate(`/items/${outcome.id}?vault=${rawTarget.id}`, { replace: true });
      return;
    }
    setError(RESULT_TEXT[outcome.result]);
  };

  const audience = (vault: (typeof targets)[number]) =>
    vault.type === 'Personal' || vault.memberCount <= 1
      ? t('shareAudienceYou')
      : t('shareAudiencePeople', { count: vault.memberCount });

  return page(
    <Stack spacing={2.5}>
      <Typography variant="body1">
        {t(mode === 'move' ? 'shareIntro' : 'shareCopyIntro', { title: item.payload.title })}
      </Typography>
      {mode === 'copy' && source.permission !== 'Manage' && (
        <Alert severity="info">{t('shareCopyOnly')}</Alert>
      )}

      {targets.length === 0 ? (
        <Alert severity="info">{t('shareNoTargets')}</Alert>
      ) : (
        <RadioGroup
          aria-label={t('shareTargets')}
          value={picked ?? ''}
          onChange={(event) => setPicked(event.target.value)}
        >
          <Stack spacing={1}>
            {targets.map((vault) => (
              <Paper
                key={vault.id}
                variant="outlined"
                sx={{
                  px: 1.5,
                  py: 1,
                  borderColor: picked === vault.id ? 'primary.main' : undefined,
                }}
              >
                <FormControlLabel
                  value={vault.id}
                  control={<Radio />}
                  sx={{ width: '100%', m: 0, gap: 1 }}
                  label={
                    <Stack direction="row" alignItems="center" gap={1.5}>
                      <VaultTile hue={vault.hue} icon={vault.icon} />
                      <Box>
                        <Typography>{vault.name ?? t('vaultUnnamed')}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {audience(vault)}
                        </Typography>
                      </Box>
                    </Stack>
                  }
                />
              </Paper>
            ))}
          </Stack>
        </RadioGroup>
      )}

      {mode === 'move' && (
        <Button
          component={Link}
          to={`/vaults/new${returnToSearch(`/items/${item.id}/share`)}`}
          startIcon={<AddRounded />}
          sx={{ alignSelf: 'flex-start' }}
        >
          {t('shareNewVault')}
        </Button>
      )}

      {target?.rotationPending && (
        <Alert severity="warning">{t('shareTargetRotationPending')}</Alert>
      )}
      <Alert severity={mode === 'move' ? 'warning' : 'info'}>
        {t(mode === 'move' ? 'shareMoveExplained' : 'shareCopyExplained')}
      </Alert>
      {error && <Alert severity="error">{t(error)}</Alert>}

      <Stack direction="row" justifyContent="flex-end" gap={1}>
        <Button component={Link} to={back} disabled={busy}>
          {t('cancel')}
        </Button>
        <Button variant="contained" disabled={!rawTarget || busy} onClick={() => void submit()}>
          {t(mode === 'move' ? 'shareMove' : 'shareCopy')}
        </Button>
      </Stack>
    </Stack>,
  );
};

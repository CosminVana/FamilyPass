import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppSelect } from '~/features/AppSelect';
import { handOverCandidates } from '~/hooks/useVaultMembers';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { useVaultMembersQuery, type VaultMemberResponse } from '~/store';

type Props = {
  vault: VaultSummary;
  onCancel: () => void;
  onConfirm: (newOwnerUserId: string) => void;
};

const labelOf = ({ displayName, email }: VaultMemberResponse) => {
  const name = displayName?.trim();
  return name ? `${name} (${email})` : email;
};

export const HandOverDialog = ({ vault, onCancel, onConfirm }: Props) => {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState('');
  const { data, isFetching, isError, refetch } = useVaultMembersQuery(vault.id, {
    refetchOnMountOrArgChange: true,
  });
  const candidates = handOverCandidates(vault, data ?? []);
  const newOwner = candidates.find((member) => member.userId === chosen)?.userId;

  const content = () => {
    if (isFetching)
      return <Skeleton variant="rounded" height={56} aria-label={t('vaultPeopleLoading')} />;
    if (isError)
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
    if (candidates.length === 0) return <Alert severity="info">{t('handOverNobody')}</Alert>;
    return (
      <AppSelect
        label={t('handOverTo')}
        value={newOwner ?? ''}
        onChange={(event) => setChosen(event.target.value as string)}
      >
        {candidates.map((member) => (
          <MenuItem key={member.userId} value={member.userId}>
            {labelOf(member)}
          </MenuItem>
        ))}
      </AppSelect>
    );
  };

  return (
    <Dialog open onClose={onCancel} maxWidth="sm" fullWidth aria-labelledby="hand-over-title">
      <DialogTitle id="hand-over-title">
        {t('handOverTitle', { name: vault.name ?? t('vaultUnnamed') })}
      </DialogTitle>
      <DialogContent>
        <Stack gap={2}>
          <Typography>{t('handOverText')}</Typography>
          {content()}
        </Stack>
      </DialogContent>
      <DialogActions>
        <AppButton onClick={onCancel} variant="text">
          {t('cancel')}
        </AppButton>
        <AppButton
          color="error"
          disabled={isFetching || !newOwner}
          onClick={() => newOwner && onConfirm(newOwner)}
        >
          {t('handOverConfirm')}
        </AppButton>
      </DialogActions>
    </Dialog>
  );
};

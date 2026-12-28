import { ChevronRightRounded } from '@mui/icons-material';
import { Chip, ListItem, ListItemButton, ListItemText, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { PermissionChip } from '~/components/PermissionChip';
import { VaultTile } from '~/components/VaultTile';
import { isPendingProblem, VAULT_PROBLEM_SHORT } from '~/features/VaultIntegrity';
import type { VaultSummary } from '~/hooks/useVaultSummaries';

type Props = {
  vault: VaultSummary;
  itemCount?: number;
  currentUserId?: string;
};

export const VaultRow = ({ vault, itemCount, currentUserId }: Props) => {
  const { t } = useTranslation();
  const name = vault.name ?? t('vaultUnnamed');
  const pending = !!vault.problem && isPendingProblem(vault.problem);
  const to =
    vault.type === 'Personal' && !vault.problem
      ? `/items?vault=${vault.id}`
      : `/vaults/${vault.id}`;

  const description = () => {
    const ownedByOther =
      vault.type === 'Shared' &&
      !!vault.ownerName &&
      !!vault.ownerUserId &&
      vault.ownerUserId.toLowerCase() !== currentUserId;
    const parts =
      vault.type === 'Personal'
        ? [t('vaultOnlyYou')]
        : [
            ...(ownedByOther ? [t('vaultOwnedBy', { name: vault.ownerName })] : []),
            vault.memberCount <= 1
              ? t('vaultOnlyYou')
              : t('vaultPeopleCount', { count: vault.memberCount }),
          ];
    if (itemCount !== undefined) parts.push(t('vaultRowItems', { count: itemCount }));
    if (vault.type === 'Personal') parts.push(t('vaultCantBeShared'));
    return parts.join(' ');
  };

  return (
    <ListItem disablePadding data-vault={vault.id}>
      <ListItemButton component={Link} to={to} sx={{ minHeight: 68, gap: 2 }}>
        <VaultTile hue={vault.hue} icon={vault.icon} blocked={!!vault.problem && !pending} />
        <ListItemText
          primary={vault.problem ? t(pending ? 'vaultPendingName' : 'vaultBlockedName') : name}
          secondary={
            vault.problem ? (
              <Typography
                component="span"
                variant="body2"
                color={pending ? 'text.secondary' : 'error'}
              >
                {t(VAULT_PROBLEM_SHORT[vault.problem])}
              </Typography>
            ) : (
              description()
            )
          }
        />
        <Stack direction="row" alignItems="center" gap={1} sx={{ flex: 'none' }}>
          {vault.rotationPending && vault.permission === 'Manage' && !vault.problem && (
            <Chip size="small" color="warning" label={t('vaultRotationPending')} />
          )}
          {vault.type !== 'Personal' && !vault.problem && (
            <PermissionChip
              permission={vault.permission.toLowerCase() as 'view' | 'edit' | 'manage'}
            />
          )}
          <ChevronRightRounded aria-hidden="true" color="action" />
        </Stack>
      </ListItemButton>
    </ListItem>
  );
};

import { FingerprintRounded } from '@mui/icons-material';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { VaultTile } from '~/components/VaultTile';
import { CompareDialog, PersonLoadState, usePerson } from '~/features/Contacts';
import { isCompared } from '~/hooks/useContacts';
import { useVaultMemberActions } from '~/hooks/useVaultMembers';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { VaultPermissionName } from '~/store';

const PERMISSIONS: VaultPermissionName[] = ['View', 'Edit', 'Manage'];

type Props = {
  open: boolean;
  userId: string;
  name: string;
  vaults: VaultSummary[];
  onClose: (added?: number) => void;
};

export const AddToVaultsDialog = ({ open, userId, name, vaults, onClose }: Props) => {
  const { t } = useTranslation();
  const { load, retry, setPerson } = usePerson(userId);
  const person = load.status === 'found' ? load.person : undefined;
  const compared = !!person && isCompared(person.state);
  const [comparing, setComparing] = useState(false);
  const { invite } = useVaultMemberActions();
  const [selected, setSelected] = useState<Map<string, VaultPermissionName>>(() => new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const add = async () => {
    if (!person || !compared) return;
    setBusy(true);
    setError(undefined);
    try {
      let added = 0;
      for (const vault of vaults) {
        const permission = selected.get(vault.id);
        if (!permission) continue;
        const sent = await invite(vault, person, permission, null);
        if (sent.result === 'notCompared') {
          setError('familyAddToVaultsBlocked');
          return;
        }
        if (sent.result === 'done') added += 1;
      }
      if (added < selected.size) setError('familyAddToVaultsPartly');
      else onClose(added);
    } catch {
      setError('familyAddToVaultsBlocked');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => onClose()} fullWidth maxWidth="sm">
      <DialogTitle>{t('familyAddToVaultsTitle', { name })}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t('familyAddToVaultsText')}
        </Typography>
        {vaults.length === 0 ? (
          <Typography>{t('familyAddToVaultsNone')}</Typography>
        ) : (
          <List disablePadding>
            {vaults.map((vault) => {
              const vaultName = vault.name ?? t('vaultUnnamed');
              const permission = selected.get(vault.id);
              return (
                <ListItem key={vault.id} disableGutters sx={{ gap: 1.5 }}>
                  <Checkbox
                    checked={!!permission}
                    onChange={(event) =>
                      setSelected((current) => {
                        const next = new Map(current);
                        if (event.target.checked) next.set(vault.id, 'View');
                        else next.delete(vault.id);
                        return next;
                      })
                    }
                    slotProps={{ input: { 'aria-label': vaultName } }}
                  />
                  <VaultTile hue={vault.hue} icon={vault.icon} />
                  <Typography sx={{ flex: 1 }} noWrap>
                    {vaultName}
                  </Typography>
                  <Select
                    size="small"
                    value={permission ?? 'View'}
                    disabled={!permission}
                    inputProps={{
                      'aria-label': t('familyInviteVaultPermission', { name: vaultName }),
                    }}
                    onChange={(event) =>
                      setSelected((current) => new Map(current).set(vault.id, event.target.value))
                    }
                  >
                    {PERMISSIONS.map((value) => (
                      <MenuItem key={value} value={value}>
                        {t(`permission${value}`)}
                      </MenuItem>
                    ))}
                  </Select>
                </ListItem>
              );
            })}
          </List>
        )}
        {load.status !== 'found' && <PersonLoadState load={load} onRetry={retry} />}
        {person && !compared && (
          <Alert
            severity="warning"
            sx={{ mt: 2 }}
            action={
              <Button
                color="inherit"
                size="small"
                startIcon={<FingerprintRounded />}
                onClick={() => setComparing(true)}
              >
                {t('grantCompare')}
              </Button>
            }
          >
            {t(
              person.state === 'changed' || person.state === 'rejected'
                ? 'familyAddToVaultsBlocked'
                : 'inviteBlockedNotCompared',
              { name },
            )}
          </Alert>
        )}
        {person && comparing && (
          <CompareDialog
            person={person}
            onClose={(next) => {
              setComparing(false);
              setPerson(next);
            }}
          />
        )}
        {error && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            {t(error)}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose()}>{t('cancel')}</Button>
        <Button
          variant="contained"
          disabled={busy || !compared || selected.size === 0}
          onClick={() => void add()}
        >
          {t('familyAddToVaultsSubmit')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

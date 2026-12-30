import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormLabel,
  List,
  ListItem,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';

import { AppTextField } from '~/components/AppTextField';
import { VaultTile } from '~/components/VaultTile';
import { AppPage } from '~/features/AppShell';
import {
  inviteEmailProblem,
  plannableVaults,
  plannedVaults,
  saveInvitationPlan,
} from '~/hooks/useFamilies';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import {
  commandErrors,
  type CreateFamilyInvitationInput,
  isTooManyRequests,
  useAppDispatch,
  useCreateFamilyInvitationMutation,
  type VaultPermissionName,
} from '~/store';

const PERMISSIONS: VaultPermissionName[] = ['View', 'Edit', 'Manage'];

export const FamilyInvite = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { familyId = '' } = useParams();
  const back = `/families/${familyId}`;
  const [createInvitation, { isLoading: sending }] = useCreateFamilyInvitationMutation();
  const { vaults } = useVaultSummaries();
  const offered = plannableVaults(vaults, familyId);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CreateFamilyInvitationInput['role']>('Member');
  const [selected, setSelected] = useState<Map<string, VaultPermissionName>>(() => new Map());
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string>();
  const emailProblem = inviteEmailProblem(email);

  const toggle = (vaultId: string, on: boolean) =>
    setSelected((current) => {
      const next = new Map(current);
      if (on) next.set(vaultId, 'View');
      else next.delete(vaultId);
      return next;
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (emailProblem || sending) return;
    setError(undefined);
    try {
      const planned = plannedVaults(selected);
      const invitation = await createInvitation({
        familyId,
        email: email.trim(),
        role,
        plannedVaults: planned,
      }).unwrap();
      const saved =
        planned.length === 0 ||
        (await dispatch(saveInvitationPlan(invitation.id, email, planned)).then(
          () => true,
          () => false,
        ));
      const notice = saved ? 'familyInviteSent' : 'familyInvitePlanNotSaved';
      void navigate(back, { replace: true, state: { notice } });
    } catch (failure) {
      const errors = commandErrors(failure);
      setError(
        errors?.Email
          ? 'familyInviteAlreadyMember'
          : errors?.PlannedVaults
            ? 'familyInviteVaultsChanged'
            : isTooManyRequests(failure)
              ? 'inviteTooMany'
              : 'familyInviteFailed',
      );
    }
  };

  return (
    <AppPage title={t('screenFamilyInvite')} backTo={back}>
      <Box sx={{ maxWidth: 680, mx: 'auto' }}>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack component="form" noValidate spacing={3} onSubmit={(e) => void submit(e)}>
            <AppTextField
              label={t('familyInviteEmail')}
              type="email"
              value={email}
              required
              autoFocus
              onChange={(event) => setEmail(event.target.value)}
              onBlur={() => setTouched(true)}
              error={touched && !!emailProblem}
              helperText={
                touched && emailProblem
                  ? t(emailProblem === 'required' ? 'familyInviteEmailRequired' : 'emailInvalid')
                  : t('familyInviteEmailHint')
              }
            />

            <FormControl>
              <FormLabel id="family-invite-role">{t('familyInviteRole')}</FormLabel>
              <RadioGroup
                aria-labelledby="family-invite-role"
                value={role}
                onChange={(event) => setRole(event.target.value as typeof role)}
              >
                {(['Member', 'Admin'] as const).map((value) => (
                  <FormControlLabel
                    key={value}
                    value={value}
                    control={<Radio />}
                    label={
                      <Box>
                        <Typography>{t(`familyRole${value}`)}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t(`familyRole${value}Text`)}
                        </Typography>
                      </Box>
                    }
                    sx={{ alignItems: 'flex-start', mb: 1, '& .MuiRadio-root': { mt: -0.75 } }}
                  />
                ))}
              </RadioGroup>
            </FormControl>

            <Box component="section" aria-labelledby="family-invite-vaults">
              <Typography id="family-invite-vaults" variant="subtitle2" component="h2">
                {t('familyInviteVaults')}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {t('familyInviteVaultsText')}
              </Typography>
              {offered.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  {t('familyInviteNoVaults')}
                </Typography>
              ) : (
                <List disablePadding aria-labelledby="family-invite-vaults">
                  {offered.map((vault) => {
                    const name = vault.name ?? t('vaultUnnamed');
                    const permission = selected.get(vault.id);
                    return (
                      <ListItem key={vault.id} disableGutters sx={{ gap: 1.5 }}>
                        <Checkbox
                          checked={!!permission}
                          onChange={(event) => toggle(vault.id, event.target.checked)}
                          slotProps={{ input: { 'aria-label': name } }}
                        />
                        <VaultTile hue={vault.hue} icon={vault.icon} />
                        <Typography sx={{ flex: 1 }} noWrap>
                          {name}
                        </Typography>
                        <Select
                          size="small"
                          value={permission ?? 'View'}
                          disabled={!permission}
                          inputProps={{ 'aria-label': t('familyInviteVaultPermission', { name }) }}
                          onChange={(event) =>
                            setSelected((current) =>
                              new Map(current).set(vault.id, event.target.value),
                            )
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
            </Box>

            <Alert severity="info">{t('familyInviteNote')}</Alert>
            {error && <Alert severity="error">{t(error)}</Alert>}
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button component={Link} to={back}>
                {t('cancel')}
              </Button>
              <Button type="submit" variant="contained" disabled={sending}>
                {t('familyInviteSend')}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Box>
    </AppPage>
  );
};

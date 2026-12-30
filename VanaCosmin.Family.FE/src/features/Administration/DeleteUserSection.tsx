import { DeleteForeverRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { AppSelect } from '~/features/AppSelect';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import {
  useAccountQuery,
  useLazyUserDeletionPreviewQuery,
  type UserDeletionPreviewResponse,
} from '~/store';

import {
  type ChosenOwners,
  deletionEffects,
  type DeletionOutcome,
  deletionState,
  lookupProblem,
  newFamilyOwners,
  personLabel,
  vaultInUseText,
} from './common';
import { useDeleteUser } from './useDeleteUser';

const LOOKUP_TEXT = {
  invalid: 'adminLookupInvalid',
  notFound: 'adminLookupNotFound',
  tooMany: 'adminLookupTooMany',
  failed: 'adminLookupFailed',
} as const;

const Preview = ({
  preview,
  onFinished,
}: {
  preview: UserDeletionPreviewResponse;
  onFinished: (outcome: DeletionOutcome) => void;
}) => {
  const { t } = useTranslation();
  const { data: account } = useAccountQuery();
  const deleteUser = useDeleteUser();
  const [chosen, setChosen] = useState<ChosenOwners>({});
  const [identityChecked, setIdentityChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const person = personLabel(preview);
  const state = deletionState({ preview, ownId: account?.id, chosen, identityChecked });

  const remove = async () => {
    const owners = newFamilyOwners(preview, chosen);
    setConfirming(false);
    if (!owners) return;
    setBusy(true);
    const outcome = await deleteUser({ userId: preview.userId, newFamilyOwners: owners });
    setBusy(false);
    onFinished(outcome);
  };

  if (state === 'ownAccount') return <Alert severity="info">{t('adminOwnAccount')}</Alert>;

  return (
    <Stack spacing={2}>
      <Typography component="h3" variant="subtitle1" fontWeight={500}>
        {t('adminEffectsHeading', { person })}
      </Typography>
      <Stack component="ul" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
        {deletionEffects(preview).map(({ key, values }) => (
          <Typography component="li" variant="body2" key={key}>
            {t(key, values)}
          </Typography>
        ))}
      </Stack>

      {state === 'inUse' ? (
        <Alert severity="warning">
          <Typography fontWeight={500}>{t('adminInUseTitle')}</Typography>
          {t('adminInUseText')}
          <Stack component="ul" spacing={0.5} sx={{ m: 0, mt: 1, pl: 2.5 }}>
            {preview.vaultsInUse.map((vault) => {
              const { key, values } = vaultInUseText(vault);
              return (
                <Typography component="li" variant="body2" key={vault.vaultId}>
                  {t(key, values)}
                </Typography>
              );
            })}
          </Stack>
        </Alert>
      ) : (
        <>
          {preview.handOvers.map(({ familyId, name, candidates }) => (
            <AppSelect
              key={familyId}
              label={t('adminNewOwner', { family: name })}
              value={chosen[familyId] ?? ''}
              disabled={busy}
              onChange={(event) =>
                setChosen((current) => ({ ...current, [familyId]: String(event.target.value) }))
              }
            >
              {candidates.map((candidate) => (
                <MenuItem key={candidate.userId} value={candidate.userId}>
                  {personLabel(candidate)}
                </MenuItem>
              ))}
            </AppSelect>
          ))}
          <FormControlLabel
            control={
              <Checkbox
                checked={identityChecked}
                disabled={busy}
                onChange={(event) => setIdentityChecked(event.target.checked)}
              />
            }
            label={t('adminIdentityChecked', { person })}
          />
          <Stack direction="row" justifyContent="flex-end">
            <AppButton
              color="error"
              disabled={busy || state !== 'ready'}
              startIcon={
                busy ? <CircularProgress size={18} color="inherit" /> : <DeleteForeverRounded />
              }
              onClick={() => setConfirming(true)}
            >
              {t(busy ? 'deleteAccountDeleting' : 'deleteAccountAction')}
            </AppButton>
          </Stack>
        </>
      )}

      <ConfirmationDialog
        open={confirming}
        confirmBtnColor="error"
        confirmBtnLabel={t('deleteAccountAction')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void remove()}
      >
        {t('adminDeleteConfirm', { person })}
      </ConfirmationDialog>
    </Stack>
  );
};

export const DeleteUserSection = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [outcome, setOutcome] = useState<DeletionOutcome>();
  const [preview, setPreview] = useState<UserDeletionPreviewResponse>();
  const [load, { error, isFetching }] = useLazyUserDeletionPreviewQuery();

  const lookUp = async () => {
    setPreview(undefined);
    setPreview((await load(email.trim())).data);
  };

  const finish = (result: DeletionOutcome) => {
    setOutcome(result);
    if (result === 'done') {
      setPreview(undefined);
      setEmail('');
    }
    if (result === 'changed') void lookUp();
  };

  return (
    <Box component="section" aria-labelledby="delete-user-heading">
      <Typography id="delete-user-heading" component="h2" variant="h6" sx={{ mb: 1.5 }}>
        {t('adminDeleteHeading')}
      </Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {t('adminDeleteText')}
          </Typography>
          <Stack
            component="form"
            noValidate
            direction={{ xs: 'column', sm: 'row' }}
            gap={1.5}
            onSubmit={(event) => {
              event.preventDefault();
              setOutcome(undefined);
              void lookUp();
            }}
          >
            <AppTextField
              label={t('adminDeleteEmail')}
              type="email"
              autoComplete="off"
              value={email}
              disabled={isFetching}
              onChange={(event) => {
                setEmail(event.target.value);
                setPreview(undefined);
                setOutcome(undefined);
              }}
              sx={{ flex: 1 }}
            />
            <AppButton type="submit" disabled={isFetching || !email.trim()} sx={{ minHeight: 56 }}>
              {t('adminDeleteLookUp')}
            </AppButton>
          </Stack>
          {outcome === 'done' && <Alert severity="success">{t('adminDeleteDone')}</Alert>}
          {outcome === 'changed' && <Alert severity="warning">{t('adminDeleteChanged')}</Alert>}
          {outcome === 'failed' && <Alert severity="error">{t('deleteAccountFailed')}</Alert>}
          {!!error && !isFetching && !preview && outcome !== 'done' && (
            <Alert severity="error">{t(LOOKUP_TEXT[lookupProblem(error)])}</Alert>
          )}
          {preview && <Preview key={preview.userId} preview={preview} onFinished={finish} />}
        </Stack>
      </Paper>
    </Box>
  );
};

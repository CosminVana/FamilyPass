import { zodResolver } from '@hookform/resolvers/zod';
import {
  CheckCircleRounded,
  RadioButtonUncheckedRounded,
  SyncLockRounded,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import { StrengthMeter } from '~/components/StrengthMeter';
import { AppPage } from '~/features/AppShell';
import {
  canChangeMasterPassword,
  type ChangeMasterPasswordResult,
  masterPasswordChecks,
  useChangeMasterPassword,
  useStrengthEstimate,
} from '~/features/MasterPassword';
import { MIN_MASTER_PASSWORD_SCORE, toStrengthLevel } from '~/security/passwordStrength';

const schema = z.object({
  current: z.string().min(1, 'currentMasterPasswordRequired'),
  next: z.string().min(1, 'masterPasswordRequired'),
  confirm: z.string(),
  loginPassword: z.string(),
  acknowledged: z.boolean(),
});

type FormData = z.infer<typeof schema>;

const PROBLEM_TEXT: Partial<Record<ChangeMasterPasswordResult['status'], string>> = {
  conflict: 'changeMasterPasswordConflict',
  failed: 'changeMasterPasswordFailed',
};

const Requirement = ({ met, children }: { met: boolean; children: string }) => {
  const { t } = useTranslation();
  return (
    <Stack component="li" direction="row" spacing={1} alignItems="center" data-met={met}>
      {met ? (
        <CheckCircleRounded fontSize="small" color="success" aria-hidden="true" />
      ) : (
        <RadioButtonUncheckedRounded fontSize="small" color="disabled" aria-hidden="true" />
      )}
      <Typography variant="body2">
        {children}
        <Box component="span" sx={visuallyHidden}>
          {` (${met ? t('requirementMet') : t('requirementNotMet')})`}
        </Box>
      </Typography>
    </Stack>
  );
};

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const;

export const ChangeMasterPassword = () => {
  const { t } = useTranslation();
  const changeMasterPassword = useChangeMasterPassword();
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [problem, setProblem] = useState<string>();

  const { control, handleSubmit, reset, resetField, setError } = useForm<FormData>({
    mode: 'onTouched',
    resolver: zodResolver(schema),
    defaultValues: { current: '', next: '', confirm: '', loginPassword: '', acknowledged: false },
  });
  const [current, next, confirm, loginPassword, acknowledged] = useWatch({
    control,
    name: ['current', 'next', 'confirm', 'loginPassword', 'acknowledged'],
  });

  const {
    score,
    crackTime,
    failed: estimatorFailed,
  } = useStrengthEstimate(next, [current, loginPassword]);
  const input = { current, next, confirm, loginPassword, score };
  const checks = masterPasswordChecks(input);
  const ready = canChangeMasterPassword(input, acknowledged);

  const strengthHint = !next
    ? undefined
    : estimatorFailed
      ? t('strengthUnavailable')
      : score === undefined
        ? undefined
        : score >= MIN_MASTER_PASSWORD_SCORE
          ? t('strengthCrackTime', { time: crackTime })
          : t('masterPasswordTooWeak');

  const submit = async (data: FormData) => {
    setBusy(true);
    setProblem(undefined);
    const result = await changeMasterPassword(data.current, data.next);
    setBusy(false);
    switch (result.status) {
      case 'changed':
        reset();
        setChanged(true);
        return;
      case 'wrongCurrent':
        setError('current', { type: 'wrong', message: 'currentMasterPasswordWrong' });
        resetField('current', { keepError: true });
        return;
      case 'cancelled':
        return;
      default:
        setProblem(PROBLEM_TEXT[result.status] ?? 'changeMasterPasswordFailed');
    }
  };

  const field = (
    name: 'current' | 'next' | 'confirm' | 'loginPassword',
    label: string,
    autoComplete: string,
    help?: string,
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field: inputProps, fieldState }) => (
        <PasswordField
          {...inputProps}
          mono
          label={label}
          autoComplete={autoComplete}
          required={name !== 'loginPassword'}
          fullWidth
          disabled={busy}
          error={!!fieldState.error}
          helperText={fieldState.error?.message ? t(fieldState.error.message) : help}
        />
      )}
    />
  );

  const rotateHint = (
    <Alert
      severity="warning"
      icon={<SyncLockRounded />}
      action={
        <Button color="inherit" size="small" component={RouterLink} to="/settings/keys">
          {t('changeMasterPasswordRotate')}
        </Button>
      }
    >
      {t('changeMasterPasswordRotateText')}
    </Alert>
  );

  if (changed)
    return (
      <AppPage title={t('screenChangeMasterPassword')} backTo="/settings">
        <Stack spacing={2} sx={{ maxWidth: 720, mx: 'auto' }}>
          <Alert severity="success">{t('masterPasswordChanged')}</Alert>
          <Typography color="text.secondary">{t('masterPasswordChangedText')}</Typography>
          <div>
            <Button variant="contained" component={RouterLink} to="/settings">
              {t('backToSettings')}
            </Button>
          </div>
        </Stack>
      </AppPage>
    );

  return (
    <AppPage title={t('screenChangeMasterPassword')} backTo="/settings">
      <Stack spacing={3} sx={{ maxWidth: 720, mx: 'auto' }}>
        <Typography color="text.secondary">{t('changeMasterPasswordLead')}</Typography>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack component="form" noValidate spacing={2.5} onSubmit={handleSubmit(submit)}>
            {problem && <Alert severity="error">{t(problem)}</Alert>}
            {field('current', t('currentMasterPassword'), 'current-password')}
            <div>
              {field('next', t('newMasterPassword'), 'new-password')}
              <StrengthMeter
                level={toStrengthLevel(next, score ?? 0)}
                hint={strengthHint}
                label={t('masterPasswordStrength')}
              />
            </div>
            {field('confirm', t('confirmNewMasterPassword'), 'new-password')}
            {field(
              'loginPassword',
              t('loginPasswordForCheck'),
              'off',
              t('loginPasswordForCheckHelp'),
            )}

            <Stack
              component="ul"
              spacing={0.75}
              aria-label={t('masterPasswordRequirements')}
              sx={{ listStyle: 'none', m: 0, p: 0 }}
            >
              <Requirement met={checks.longEnough}>{t('requirementLength')}</Requirement>
              <Requirement met={checks.strongEnough}>{t('requirementStrength')}</Requirement>
              <Requirement met={checks.differsFromCurrent}>
                {t('requirementDiffersFromCurrent')}
              </Requirement>
              {!!loginPassword && (
                <Requirement met={checks.differsFromLogin}>{t('requirementDiffers')}</Requirement>
              )}
              <Requirement met={checks.matches}>{t('requirementMatches')}</Requirement>
            </Stack>

            <Controller
              name="acknowledged"
              control={control}
              render={({ field: { value, onChange, onBlur, ref } }) => (
                <FormControlLabel
                  sx={(theme) => ({
                    m: 0,
                    p: 1.5,
                    alignItems: 'flex-start',
                    borderRadius: 2,
                    bgcolor: theme.palette.tint.error50,
                    border: `1px solid ${theme.palette.error.light}`,
                  })}
                  control={
                    <Checkbox
                      checked={value}
                      onChange={(event) => onChange(event.target.checked)}
                      onBlur={onBlur}
                      inputRef={ref}
                      disabled={busy}
                      sx={{ mt: -0.75 }}
                    />
                  }
                  label={
                    <Trans i18nKey="masterPasswordAcknowledgement" components={{ b: <b /> }} />
                  }
                />
              )}
            />

            <Stack direction="row" justifyContent="flex-end">
              <AppButton
                type="submit"
                disabled={!ready || busy}
                startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
              >
                {busy ? t('changingMasterPassword') : t('changeMasterPassword')}
              </AppButton>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {t('changeMasterPasswordNote')}
            </Typography>
          </Stack>
        </Paper>
        {rotateHint}
      </Stack>
    </AppPage>
  );
};

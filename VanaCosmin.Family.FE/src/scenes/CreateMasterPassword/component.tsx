import { zodResolver } from '@hookform/resolvers/zod';
import {
  CheckCircleRounded,
  KeyRounded,
  LightbulbOutlined,
  LoginRounded,
  RadioButtonUncheckedRounded,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Stack,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import { StrengthMeter } from '~/components/StrengthMeter';
import { AuthLayout } from '~/features/AuthLayout';
import {
  type CreateAccountResult,
  useCreateAccount,
  useRegistration,
} from '~/features/Registration';
import { isPasswordReuse } from '~/security/passwordReuse';
import {
  estimateStrength,
  MIN_MASTER_PASSWORD_SCORE,
  type StrengthEstimate,
  toStrengthLevel,
} from '~/security/passwordStrength';

import { isLongEnough } from './common';

const masterPasswordSchema = z
  .object({
    masterPassword: z.string().min(1, 'masterPasswordRequired'),
    confirmMasterPassword: z.string(),
    acknowledged: z.boolean().refine((value) => value, 'acknowledgeRequired'),
  })
  .refine((data) => data.masterPassword === data.confirmMasterPassword, {
    path: ['confirmMasterPassword'],
    message: 'passwordsDoNotMatch',
  });

type MasterPasswordFormData = z.infer<typeof masterPasswordSchema>;

type Estimate = StrengthEstimate & { for: string };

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

export const CreateMasterPassword = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createAccount = useCreateAccount();
  const { account, setLoginPasswordError } = useRegistration();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [estimate, setEstimate] = useState<Estimate>();
  const [estimatorFailed, setEstimatorFailed] = useState(false);

  const { control, handleSubmit, reset } = useForm<MasterPasswordFormData>({
    mode: 'onTouched',
    resolver: zodResolver(masterPasswordSchema),
    defaultValues: { masterPassword: '', confirmMasterPassword: '', acknowledged: false },
  });
  const [masterPassword, confirmMasterPassword, acknowledged] = useWatch({
    control,
    name: ['masterPassword', 'confirmMasterPassword', 'acknowledged'],
  });

  useEffect(() => {
    if (!masterPassword || !account) return;
    let current = true;
    estimateStrength(masterPassword, [account.email, account.loginPassword])
      .then((result) => {
        if (current) setEstimate({ ...result, for: masterPassword });
      })
      .catch(() => {
        if (current) setEstimatorFailed(true);
      });
    return () => {
      current = false;
    };
  }, [masterPassword, account]);

  if (!account) return <Navigate replace to="/register" />;

  const score = estimate?.for === masterPassword ? estimate.score : undefined;
  const strongEnough = score !== undefined && score >= MIN_MASTER_PASSWORD_SCORE;
  const longEnough = isLongEnough(masterPassword);
  const differs = !!masterPassword && !isPasswordReuse(masterPassword, account.loginPassword);
  const matches = !!masterPassword && masterPassword === confirmMasterPassword;
  const ready = strongEnough && longEnough && differs && matches && acknowledged;

  const strengthHint = !masterPassword
    ? undefined
    : estimatorFailed
      ? t('strengthUnavailable')
      : score === undefined
        ? undefined
        : strongEnough
          ? t('strengthCrackTime', { time: estimate?.crackTime })
          : t('masterPasswordTooWeak');

  const onSubmit = async (data: MasterPasswordFormData) => {
    setBusy(true);
    setFailed(false);
    let result: CreateAccountResult;
    try {
      result = await createAccount({
        email: account.email,
        loginPassword: account.loginPassword,
        masterPassword: data.masterPassword,
      });
    } catch {
      result = { status: 'failed' };
    }

    switch (result.status) {
      case 'registered':
        reset();
        void navigate('/register/confirm-email', {
          replace: true,
          state: { email: account.email },
        });
        return;
      case 'loginPasswordRejected':
        reset();
        setLoginPasswordError(result.message);
        void navigate('/register');
        return;
      case 'failed':
        setBusy(false);
        setFailed(true);
    }
  };

  return (
    <AuthLayout
      asideTitle={t('masterPasswordAsideTitle')}
      asideText={t('masterPasswordAsideText')}
      step={{ current: 2, total: 2, name: t('registerStepMasterPassword') }}
      backTo="/register"
      backDisabled={busy}
    >
      <Stack component="form" noValidate onSubmit={handleSubmit(onSubmit)} spacing={2.5}>
        <div>
          <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
            {t('masterPasswordTitle')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('masterPasswordLead')}
          </Typography>
        </div>

        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
          <Box sx={(theme) => ({ p: 1.5, borderRadius: 2, bgcolor: theme.palette.tint.grey })}>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <LoginRounded fontSize="small" aria-hidden="true" />
              <Typography variant="subtitle2">{t('loginPassword')}</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {t('compareLoginPassword')}
            </Typography>
          </Box>
          <Box sx={(theme) => ({ p: 1.5, borderRadius: 2, bgcolor: theme.palette.tint.ember50 })}>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <KeyRounded fontSize="small" aria-hidden="true" />
              <Typography variant="subtitle2">{t('masterPassword')}</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {t('compareMasterPassword')}
            </Typography>
          </Box>
        </Box>

        <div>
          <Controller
            name="masterPassword"
            control={control}
            render={({ field, fieldState }) => (
              <PasswordField
                {...field}
                mono
                label={t('masterPassword')}
                autoComplete="new-password"
                required
                fullWidth
                disabled={busy}
                error={!!fieldState.error}
                helperText={fieldState.error?.message && t(fieldState.error.message)}
              />
            )}
          />
          <StrengthMeter
            level={toStrengthLevel(masterPassword, score ?? 0)}
            hint={strengthHint}
            label={t('masterPasswordStrength')}
          />
        </div>
        <Controller
          name="confirmMasterPassword"
          control={control}
          render={({ field, fieldState }) => (
            <PasswordField
              {...field}
              mono
              label={t('confirmMasterPassword')}
              autoComplete="new-password"
              required
              fullWidth
              disabled={busy}
              error={!!fieldState.error}
              helperText={fieldState.error?.message && t(fieldState.error.message)}
            />
          )}
        />

        <Stack
          component="ul"
          spacing={0.75}
          aria-label={t('masterPasswordRequirements')}
          sx={{ listStyle: 'none', m: 0, p: 0 }}
        >
          <Requirement met={longEnough}>{t('requirementLength')}</Requirement>
          <Requirement met={strongEnough}>{t('requirementStrength')}</Requirement>
          <Requirement met={differs}>{t('requirementDiffers')}</Requirement>
          <Requirement met={matches}>{t('requirementMatches')}</Requirement>
        </Stack>

        <Alert severity="info" icon={<LightbulbOutlined />}>
          <Trans i18nKey="masterPasswordTip" components={{ b: <b /> }} />
        </Alert>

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
              label={<Trans i18nKey="masterPasswordAcknowledgement" components={{ b: <b /> }} />}
            />
          )}
        />

        {failed && <Alert severity="error">{t('registerFailed')}</Alert>}

        <div>
          <AppButton
            type="submit"
            size="large"
            fullWidth
            disabled={!ready || busy}
            startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
          >
            {busy ? t('creatingKeys') : t('createAccount')}
          </AppButton>
          <Typography
            variant="caption"
            color="text.secondary"
            component="p"
            textAlign="center"
            sx={{ mt: 1 }}
          >
            {t('createAccountTakesTime')}
          </Typography>
        </div>
      </Stack>
    </AuthLayout>
  );
};

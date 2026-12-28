import { zodResolver } from '@hookform/resolvers/zod';
import { LockRounded } from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  CircularProgress,
  Link,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { BrandMark } from '~/components/BrandMark';
import { PasswordField } from '~/components/PasswordField';
import { useFinishAccountDeletion } from '~/features/AccountDeletion';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { SignOutButton } from '~/features/SignOutButton';
import { cancelUnlock, useUnlock, useUnlockThrottle } from '~/features/Unlock';
import {
  noticeDismissed,
  useAccountQuery,
  useAppDispatch,
  useAppStateSelector,
  usePreferencesQuery,
} from '~/store';

const unlockSchema = z.object({ masterPassword: z.string().min(1, 'masterPasswordRequired') });

type UnlockFormData = z.infer<typeof unlockSchema>;

type Problem = 'wrongPassword' | 'failed' | 'kdfOutOfRange' | 'integrity' | 'personalVaultMissing';

const REFUSED_TEXT = {
  kdfOutOfRange: 'unlockRefusedKdf',
  integrity: 'unlockRefusedIntegrity',
  personalVaultMissing: 'unlockPersonalVaultMissing',
} as const;

const FINISH_DELETION_ERROR = {
  blocked: 'unlockFinishDeletionBlocked',
  failed: 'unlockFinishDeletionFailed',
} as const;

export const Unlock = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const unlock = useUnlock();
  const throttle = useUnlockThrottle();
  const dispatch = useAppDispatch();
  const authKeyRejected = useAppStateSelector((state) => state.auth.notice === 'authKeyRejected');
  const { data: account } = useAccountQuery();
  const { data: preferences } = usePreferencesQuery();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const finishAccountDeletion = useFinishAccountDeletion();
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [finishError, setFinishError] = useState<keyof typeof FINISH_DELETION_ERROR>();

  const runFinishDeletion = async () => {
    setConfirmFinish(false);
    setFinishError(undefined);
    setBusy(true);
    const result = await finishAccountDeletion();
    setBusy(false);
    if (result === 'blocked' || result === 'failed') setFinishError(result);
  };

  useEffect(() => {
    cancelUnlock();
  }, []);

  const { control, handleSubmit, resetField } = useForm<UnlockFormData>({
    resolver: zodResolver(unlockSchema),
    defaultValues: { masterPassword: '' },
  });

  const onSubmit = async ({ masterPassword }: UnlockFormData) => {
    setBusy(true);
    setProblem(undefined);
    const outcome = await unlock(masterPassword);
    resetField('masterPassword');

    switch (outcome.status) {
      case 'unlocked':
        throttle.reset();
        dispatch(noticeDismissed());
        break;
      case 'passwordReuse':
        void navigate(`/unlock/change-login-password${search}`);
        break;
      case 'wrongPassword':
        throttle.recordFailure();
        setProblem('wrongPassword');
        break;
      case 'refused':
        setProblem(outcome.reason);
        break;
      case 'failed':
        setProblem('failed');
    }
    setBusy(false);
  };

  const waiting = throttle.secondsLeft > 0;
  const refused =
    problem === 'kdfOutOfRange' || problem === 'integrity' || problem === 'personalVaultMissing';

  return (
    <Box
      component="main"
      sx={(theme) => ({
        minHeight: '100dvh',
        display: 'flex',
        alignItems: { xs: 'stretch', sm: 'center' },
        justifyContent: 'center',
        bgcolor: { sm: theme.palette.tint.grey },
        p: { sm: 3 },
      })}
    >
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          maxWidth: { sm: 460 },
          display: 'flex',
          flexDirection: 'column',
          p: { xs: 2, sm: 4 },
          borderRadius: { xs: 0, sm: 3 },
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Stack direction="row" alignItems="center" spacing={1.25}>
            <BrandMark />
            <Typography component="span" sx={{ fontSize: '1.125rem', fontWeight: 700 }}>
              {t('appName')}
            </Typography>
          </Stack>
          <SignOutButton variant="text" size="small" />
        </Stack>

        <Stack alignItems="center" textAlign="center" spacing={1} sx={{ mt: 4 }}>
          <Badge
            overlap="circular"
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            badgeContent={<LockRounded sx={{ fontSize: 16 }} aria-hidden="true" />}
            color="primary"
          >
            <Avatar aria-hidden="true" sx={{ bgcolor: 'hues.deep', width: 72, height: 72 }}>
              {account?.email.charAt(0).toLocaleUpperCase()}
            </Avatar>
          </Badge>
          <Typography variant="h4" component="h1" sx={{ pt: 1 }}>
            {t('unlockTitle')}
          </Typography>
          {account && (
            <Typography variant="body2" color="text.secondary">
              {account.email}
            </Typography>
          )}
          {preferences && (
            <Typography variant="caption" color="text.secondary">
              {t('unlockIdleHint', { count: preferences.autoLockMinutes })}
            </Typography>
          )}
        </Stack>

        <Stack
          component="form"
          noValidate
          onSubmit={handleSubmit(onSubmit)}
          spacing={2.5}
          sx={{ mt: 3 }}
        >
          {authKeyRejected && <Alert severity="warning">{t('authKeyRejected')}</Alert>}
          <Controller
            name="masterPassword"
            control={control}
            render={({ field, fieldState }) => (
              <PasswordField
                {...field}
                mono
                autoFocus
                label={t('masterPassword')}
                placeholder={t('unlockPlaceholder')}
                autoComplete="current-password"
                fullWidth
                disabled={busy}
                error={!!fieldState.error || problem === 'wrongPassword'}
                helperText={
                  fieldState.error?.message
                    ? t(fieldState.error.message)
                    : problem === 'wrongPassword'
                      ? t('unlockWrongPassword')
                      : undefined
                }
              />
            )}
          />

          {waiting && (
            <Typography role="status" variant="body2" color="text.secondary">
              {t('unlockTooManyAttempts', { seconds: throttle.secondsLeft })}
            </Typography>
          )}
          {problem === 'failed' && <Alert severity="error">{t('unlockFailed')}</Alert>}
          {refused && (
            <Alert severity="error">
              <Typography variant="subtitle2" component="p">
                {t('unlockRefusedTitle')}
              </Typography>
              {t(REFUSED_TEXT[problem])}
              {problem === 'personalVaultMissing' && (
                <Box sx={{ mt: 1.5 }}>
                  <AppButton
                    variant="outlined"
                    color="error"
                    size="small"
                    disabled={busy}
                    onClick={() => setConfirmFinish(true)}
                  >
                    {t('unlockFinishDeletionAction')}
                  </AppButton>
                </Box>
              )}
            </Alert>
          )}
          {finishError && <Alert severity="error">{t(FINISH_DELETION_ERROR[finishError])}</Alert>}
          <ConfirmationDialog
            open={confirmFinish}
            onCancel={() => setConfirmFinish(false)}
            onConfirm={() => void runFinishDeletion()}
            confirmBtnLabel={t('unlockFinishDeletionConfirmAction')}
            confirmBtnColor="error"
          >
            {t('unlockFinishDeletionConfirm')}
          </ConfirmationDialog>

          <div>
            <AppButton
              type="submit"
              size="large"
              fullWidth
              disabled={busy || waiting}
              startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
            >
              {busy ? t('unlocking') : t('unlock')}
            </AppButton>
            <Typography textAlign="center" variant="body2" sx={{ mt: 2 }}>
              <Link component={RouterLink} to="/forgot-master-password" underline="hover">
                {t('forgotMasterPassword')}
              </Link>
            </Typography>
          </div>
        </Stack>
      </Paper>
    </Box>
  );
};

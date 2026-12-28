import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { useState, useSyncExternalStore } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import { isStepUpPending, settleStepUp, subscribeStepUp } from '~/store';

import { useConfirmStepUp } from './useConfirmStepUp';

const stepUpSchema = z.object({ password: z.string().min(1, 'loginPasswordRequired') });

type StepUpFormData = z.infer<typeof stepUpSchema>;

type Problem = 'lockedOut' | 'tooManyRequests' | 'failed';

const PROBLEM_TEXT: Record<Problem, string> = {
  lockedOut: 'signInLockedOut',
  tooManyRequests: 'signInTooManyRequests',
  failed: 'stepUpFailed',
};

export const StepUpDialog = () => {
  const open = useSyncExternalStore(subscribeStepUp, isStepUpPending);

  return open ? <StepUpForm /> : null;
};

const StepUpForm = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.only('xs'));
  const confirmStepUp = useConfirmStepUp();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();

  const { control, handleSubmit, resetField, setError } = useForm<StepUpFormData>({
    resolver: zodResolver(stepUpSchema),
    defaultValues: { password: '' },
  });

  const onSubmit = async ({ password }: StepUpFormData) => {
    setBusy(true);
    setProblem(undefined);
    const result = await confirmStepUp(password);
    if (result.status === 'confirmed') return;

    resetField('password');
    if (result.status === 'wrongPassword') {
      setError('password', { type: 'server', message: 'stepUpWrongPassword' });
    } else {
      setProblem(result.status);
    }
    setBusy(false);
  };

  return (
    <Dialog
      open
      fullScreen={fullScreen}
      fullWidth
      maxWidth="xs"
      onClose={() => !busy && settleStepUp(false)}
      aria-labelledby="step-up-title"
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)}>
        <DialogTitle id="step-up-title">{t('stepUpTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>{t('stepUpLead')}</DialogContentText>
          {problem && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {t(PROBLEM_TEXT[problem])}
            </Alert>
          )}
          <Controller
            name="password"
            control={control}
            render={({ field, fieldState }) => (
              <PasswordField
                {...field}
                label={t('loginPassword')}
                autoComplete="current-password"
                autoFocus
                required
                fullWidth
                disabled={busy}
                error={!!fieldState.error}
                helperText={fieldState.error?.message && t(fieldState.error.message)}
              />
            )}
          />
        </DialogContent>
        <DialogActions>
          <AppButton
            variant="text"
            color="inherit"
            disabled={busy}
            onClick={() => settleStepUp(false)}
          >
            {t('cancel')}
          </AppButton>
          <AppButton
            type="submit"
            disabled={busy}
            startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
          >
            {busy ? t('confirming') : t('confirm')}
          </AppButton>
        </DialogActions>
      </form>
    </Dialog>
  );
};

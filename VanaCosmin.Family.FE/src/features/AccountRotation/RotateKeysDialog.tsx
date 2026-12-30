import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { PasswordField } from '~/components/PasswordField';
import { StrengthMeter } from '~/components/StrengthMeter';
import {
  canChangeMasterPassword,
  masterPasswordChecks,
  strengthHint,
  useStrengthEstimate,
} from '~/features/MasterPassword';
import { opensAccount } from '~/features/Unlock';
import {
  DamageList,
  RotationQuestionDialog,
  type RotationStopReason,
  useRotationQuestion,
  type VaultDamage,
} from '~/features/VaultRotation';
import { useStepUp } from '~/hooks/useStepUp';
import { toStrengthLevel } from '~/security/passwordStrength';
import { useAppDispatch, useLazyAccountKeysQuery, useVaultsQuery } from '~/store';

import { planAccountRotation } from './plan';
import {
  type AccountRotationOutcome,
  type AccountRotationStep,
  rotateAccountWithQuestions,
} from './rotateAccount';

type Stage = 'explain' | 'password' | 'running';

const STEP_TEXT: Record<AccountRotationStep, string> = {
  reading: 'rotateKeysStepReading',
  encrypting: 'rotateKeysStepEncrypting',
  sending: 'rotateKeysStepSending',
};

const STOP_TEXT: Record<RotationStopReason, string> = {
  notInRoster: 'rotateKeysNotInRoster',
  keyChanged: 'rotateKeysKeyChanged',
  stillListed: 'rotateKeysStillListed',
  listChanged: 'rotateKeysConflict',
  contactsUnavailable: 'rotateKeysContactsUnavailable',
  outdated: 'rotateKeysOutdated',
  otherKey: 'rotateKeysOtherKey',
  unpinned: 'rotateKeysUnpinned',
  rosterRefused: 'rotateKeysRosterRefused',
  notManager: 'rotateKeysNotManager',
  personalShared: 'rotateKeysPersonalShared',
  damaged: 'rotateKeysDamaged',
};

const outcomeText = (outcome: Exclude<AccountRotationOutcome, { result: 'done' }>) => {
  switch (outcome.result) {
    case 'stopped':
      return STOP_TEXT[outcome.reason];
    case 'vaultUnavailable':
      return 'rotateKeysVaultUnavailable';
    case 'accessDiffers':
      return 'rotateKeysAccessDiffers';
    case 'conflict':
      return 'rotateKeysConflict';
    case 'tooMany':
      return 'rotateKeysTooMany';
    default:
      return 'rotateKeysFailed';
  }
};

interface Props {
  open: boolean;
  onClose: () => void;
}

export const RotateKeysDialog = ({ open, onClose }: Props) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { requireStepUp } = useStepUp();
  const [loadKeys] = useLazyAccountKeysQuery();
  const { data: vaults } = useVaultsQuery();
  const { ask, question } = useRotationQuestion();
  const [stage, setStage] = useState<Stage>('explain');
  const [step, setStep] = useState<AccountRotationStep>('reading');
  const [problem, setProblem] = useState<{ key: string; name?: string; damage?: VaultDamage }>();
  const [current, setCurrent] = useState('');
  const [currentWrong, setCurrentWrong] = useState(false);
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [checking, setChecking] = useState(false);

  const strength = useStrengthEstimate(next, [current]);
  const input = { current, next, confirm, score: strength.score };
  const checks = masterPasswordChecks(input);
  const ready = canChangeMasterPassword(input, acknowledged);
  const plan = vaults ? planAccountRotation(vaults) : undefined;

  const close = () => {
    if (stage === 'running') return;
    setStage('explain');
    setProblem(undefined);
    setCurrent('');
    setNext('');
    setConfirm('');
    setAcknowledged(false);
    setCurrentWrong(false);
    onClose();
  };

  const start = async () => {
    setProblem(undefined);
    setChecking(true);
    let opens = false;
    try {
      opens = await opensAccount(current, await loadKeys().unwrap());
    } catch {
      setChecking(false);
      setProblem({ key: 'rotateKeysFailed' });
      return;
    }
    setChecking(false);
    if (!opens) {
      setCurrentWrong(true);
      return;
    }
    if (!(await requireStepUp())) return;

    setStage('running');
    const outcome = await dispatch(rotateAccountWithQuestions(next, ask, setStep));
    if (outcome.result === 'done') return;
    setStage('password');
    const stopped = outcome.result === 'stopped' ? outcome : undefined;
    setProblem({
      key: outcomeText(outcome),
      name: stopped?.damage ? (stopped.damage.vaultName ?? t('vaultUnnamed')) : stopped?.name,
      damage: stopped?.damage,
    });
  };

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle>{t('rotateKeysTitle')}</DialogTitle>
      <DialogContent>
        {stage === 'explain' && (
          <Stack spacing={2}>
            <Typography>{t('rotateKeysLead')}</Typography>
            <Box component="ul" sx={{ m: 0, pl: 3 }}>
              <li>{t('rotateKeysConsequenceKeys')}</li>
              <li>
                {t('rotateKeysConsequenceVaults', {
                  managed: plan?.managed.length ?? 0,
                  others: plan?.others.length ?? 0,
                })}
              </li>
              <li>{t('rotateKeysConsequenceFingerprint')}</li>
              <li>{t('rotateKeysConsequenceSessions')}</li>
            </Box>
            <Alert severity="info">{t('rotateKeysWhen')}</Alert>
          </Stack>
        )}

        {stage === 'password' && (
          <Stack spacing={2} sx={{ pt: 1 }}>
            {problem && (
              <Alert severity="error">
                {t(problem.key, { name: problem.name ?? '' })}
                {problem.damage && <DamageList damage={problem.damage} />}
              </Alert>
            )}
            <PasswordField
              mono
              label={t('currentMasterPassword')}
              autoComplete="current-password"
              value={current}
              onChange={(event) => {
                setCurrent(event.target.value);
                setCurrentWrong(false);
              }}
              error={currentWrong}
              helperText={currentWrong ? t('currentMasterPasswordWrong') : undefined}
              disabled={checking}
              required
              fullWidth
            />
            <div>
              <PasswordField
                mono
                label={t('newMasterPassword')}
                autoComplete="new-password"
                value={next}
                onChange={(event) => setNext(event.target.value)}
                disabled={checking}
                required
                fullWidth
              />
              <StrengthMeter
                level={toStrengthLevel(next, strength.score ?? 0)}
                hint={strengthHint(t, next, strength)}
                label={t('masterPasswordStrength')}
              />
            </div>
            <PasswordField
              mono
              label={t('confirmNewMasterPassword')}
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              error={!!confirm && !checks.matches}
              helperText={confirm && !checks.matches ? t('passwordsDoNotMatch') : undefined}
              disabled={checking}
              required
              fullWidth
            />
            {next && !checks.differsFromCurrent && (
              <Alert severity="warning">{t('requirementDiffersFromCurrent')}</Alert>
            )}
            <FormControlLabel
              sx={{ alignItems: 'flex-start', m: 0 }}
              control={
                <Checkbox
                  checked={acknowledged}
                  onChange={(event) => setAcknowledged(event.target.checked)}
                  disabled={checking}
                  sx={{ mt: -0.75 }}
                />
              }
              label={<Trans i18nKey="masterPasswordAcknowledgement" components={{ b: <b /> }} />}
            />
          </Stack>
        )}

        {stage === 'running' && (
          <Stack spacing={2} aria-busy="true" sx={{ py: 2 }}>
            <Typography>{t(STEP_TEXT[step])}</Typography>
            <LinearProgress />
            <Typography variant="body2" color="text.secondary">
              {t('rotateKeysKeepOpen')}
            </Typography>
            {question && <RotationQuestionDialog {...question} />}
          </Stack>
        )}
      </DialogContent>
      {stage !== 'running' && (
        <DialogActions>
          <Button onClick={close} disabled={checking}>
            {t('cancel')}
          </Button>
          {stage === 'explain' ? (
            <Button variant="contained" onClick={() => setStage('password')} disabled={!plan}>
              {t('continue')}
            </Button>
          ) : (
            <Button
              variant="contained"
              color="error"
              onClick={() => void start()}
              disabled={!ready || checking}
              startIcon={checking ? <CircularProgress size={18} color="inherit" /> : undefined}
            >
              {t('rotateKeysConfirm')}
            </Button>
          )}
        </DialogActions>
      )}
    </Dialog>
  );
};

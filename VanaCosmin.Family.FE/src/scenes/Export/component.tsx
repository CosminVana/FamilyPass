import { LockRounded, WarningAmberRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  FormGroup,
  Paper,
  Radio,
  RadioGroup,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { PasswordField } from '~/components/PasswordField';
import { StrengthMeter } from '~/components/StrengthMeter';
import { AppPage } from '~/features/AppShell';
import {
  defaultSelection,
  type ExportFormat,
  exportProblem,
  exportVaults,
  toExportEntries,
  useExport,
} from '~/features/Export';
import { useStrengthEstimate } from '~/features/MasterPassword';
import { useAllDecryptedItems } from '~/features/VaultData';
import { useFolders } from '~/hooks/useFolders';
import { MIN_MASTER_PASSWORD_SCORE, toStrengthLevel } from '~/security/passwordStrength';

const FORMATS: { value: ExportFormat; label: string; text: string }[] = [
  { value: 'encryptedJson', label: 'exportFormatEncrypted', text: 'exportFormatEncryptedText' },
  { value: 'json', label: 'exportFormatJson', text: 'exportFormatJsonText' },
  { value: 'csv', label: 'exportFormatCsv', text: 'exportFormatCsvText' },
];

export const Export = () => {
  const { t } = useTranslation();
  const runExport = useExport();
  const { items, vaults: summaries, isLoading, isError } = useAllDecryptedItems();
  const vaults = useMemo(() => exportVaults(summaries, items), [summaries, items]);
  const vaultIds = useMemo(() => vaults.map((vault) => vault.id), [vaults]);
  const { folders } = useFolders(vaultIds);

  const [picked, setPicked] = useState<Set<string>>();
  const selected = picked ?? defaultSelection(vaults);
  const [format, setFormat] = useState<ExportFormat>('encryptedJson');
  const [plainAcknowledged, setPlainAcknowledged] = useState(false);
  const [filePassword, setFilePassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [masterWrong, setMasterWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    severity: 'success' | 'warning' | 'error';
    key: string;
  }>();
  const { score, crackTime, failed } = useStrengthEstimate(
    format === 'encryptedJson' ? filePassword : '',
    [masterPassword],
  );

  const problem = exportProblem({
    format,
    selected,
    plainAcknowledged,
    filePassword,
    confirmPassword,
    score,
  });
  const sharedSelected = vaults.some((vault) => vault.shared && selected.has(vault.id));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };

  const submit = async () => {
    setBusy(true);
    setResult(undefined);
    const { entries } = toExportEntries(items, vaults, selected, folders, t('vaultUnnamed'));
    const outcome = await runExport({
      masterPassword,
      format,
      entries,
      vaultCount: selected.size,
      filePassword: format === 'encryptedJson' ? filePassword : undefined,
    });
    setBusy(false);
    if (outcome.status === 'wrongMasterPassword') {
      setMasterWrong(true);
      return;
    }
    setMasterPassword('');
    if (outcome.status === 'failed') {
      setResult({ severity: 'error', key: 'exportFailed' });
      return;
    }
    setFilePassword('');
    setConfirmPassword('');
    setResult(
      outcome.reported
        ? { severity: 'success', key: 'exportDone' }
        : { severity: 'warning', key: 'exportDoneNotReported' },
    );
  };

  const strengthHint = !filePassword
    ? undefined
    : failed
      ? t('strengthUnavailable')
      : score === undefined
        ? undefined
        : score >= MIN_MASTER_PASSWORD_SCORE
          ? t('strengthCrackTime', { time: crackTime })
          : t('exportFilePasswordWeak');

  const body = () => {
    if (isLoading)
      return (
        <Box aria-busy="true" aria-label={t('exportLoading')}>
          <Skeleton height={120} />
        </Box>
      );
    if (isError) return <Alert severity="error">{t('exportLoadFailed')}</Alert>;
    return (
      <Stack spacing={3}>
        {result && <Alert severity={result.severity}>{t(result.key)}</Alert>}

        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography component="h2" variant="h6" sx={{ mb: 1 }}>
            {t('exportVaults')}
          </Typography>
          <FormGroup>
            {vaults.map((vault) => (
              <FormControlLabel
                key={vault.id}
                control={
                  <Checkbox
                    checked={selected.has(vault.id)}
                    onChange={() => toggle(vault.id)}
                    disabled={busy}
                  />
                }
                label={t('exportVaultLabel', {
                  name: vault.name || t('vaultUnnamed'),
                  count: vault.itemCount,
                })}
              />
            ))}
          </FormGroup>
          {sharedSelected && (
            <Alert severity="warning" sx={{ mt: 1 }}>
              {t('exportSharedWarning')}
            </Alert>
          )}
        </Paper>

        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography component="h2" variant="h6" sx={{ mb: 1 }}>
            {t('exportFormat')}
          </Typography>
          <RadioGroup
            value={format}
            onChange={(event) => setFormat(event.target.value as ExportFormat)}
            sx={{ display: 'grid', gap: 1, gridTemplateColumns: { md: 'repeat(3, 1fr)' } }}
          >
            {FORMATS.map((option) => (
              <Paper
                key={option.value}
                variant="outlined"
                sx={{
                  p: 1.5,
                  borderColor: format === option.value ? 'primary.main' : undefined,
                }}
              >
                <FormControlLabel
                  value={option.value}
                  control={<Radio disabled={busy} />}
                  label={<Typography fontWeight={600}>{t(option.label)}</Typography>}
                />
                <Typography variant="body2" color="text.secondary">
                  {t(option.text)}
                </Typography>
              </Paper>
            ))}
          </RadioGroup>

          {format === 'encryptedJson' ? (
            <Stack spacing={2} sx={{ mt: 2 }}>
              <div>
                <PasswordField
                  mono
                  label={t('exportFilePassword')}
                  autoComplete="new-password"
                  value={filePassword}
                  onChange={(event) => setFilePassword(event.target.value)}
                  disabled={busy}
                  required
                  fullWidth
                />
                <StrengthMeter
                  level={toStrengthLevel(filePassword, score ?? 0)}
                  hint={strengthHint}
                  label={t('exportFilePasswordStrength')}
                />
              </div>
              <PasswordField
                mono
                label={t('exportConfirmFilePassword')}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                error={!!confirmPassword && confirmPassword !== filePassword}
                helperText={
                  confirmPassword && confirmPassword !== filePassword
                    ? t('passwordsDoNotMatch')
                    : t('exportFilePasswordHelp')
                }
                disabled={busy}
                required
                fullWidth
              />
            </Stack>
          ) : (
            <Stack spacing={1} sx={{ mt: 2 }}>
              <Alert severity="error" icon={<WarningAmberRounded />}>
                {t('exportPlainWarning')}
              </Alert>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={plainAcknowledged}
                    onChange={(event) => setPlainAcknowledged(event.target.checked)}
                    disabled={busy}
                  />
                }
                label={t('exportPlainAcknowledge')}
              />
            </Stack>
          )}
        </Paper>

        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            <PasswordField
              mono
              label={t('exportMasterPassword')}
              autoComplete="current-password"
              value={masterPassword}
              onChange={(event) => {
                setMasterPassword(event.target.value);
                setMasterWrong(false);
              }}
              error={masterWrong}
              helperText={
                masterWrong ? t('currentMasterPasswordWrong') : t('exportMasterPasswordHelp')
              }
              disabled={busy}
              required
              fullWidth
            />
            <Stack direction="row" justifyContent="flex-end">
              <AppButton
                onClick={() => void submit()}
                disabled={!!problem || !masterPassword || busy}
                startIcon={busy ? <CircularProgress size={18} color="inherit" /> : <LockRounded />}
              >
                {busy ? t('exporting') : t('exportAction')}
              </AppButton>
            </Stack>
          </Stack>
        </Paper>
      </Stack>
    );
  };

  return (
    <AppPage title={t('screenExport')} backTo="/settings">
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {t('exportLead')}
        </Typography>
        {body()}
      </Box>
    </AppPage>
  );
};

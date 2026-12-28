import {
  CheckRounded,
  ContentCopyRounded,
  NotesRounded,
  PasswordRounded,
  RefreshRounded,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  IconButton,
  List,
  ListItem,
  MenuItem,
  Paper,
  Slider,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppSnackbar } from '~/components/AppSnackbar';
import { AppTextField } from '~/components/AppTextField';
import { SecretText } from '~/components/SecretText';
import { SettingRow } from '~/components/SettingRow';
import { StrengthMeter } from '~/components/StrengthMeter';
import {
  generatePassphrase,
  generatePassword,
  loadWordlist,
  PASSPHRASE_WORDS_MAX,
  PASSPHRASE_WORDS_MIN,
  passphraseEntropyBits,
  type PassphraseOptions,
  PASSWORD_LENGTH_MAX,
  PASSWORD_LENGTH_MIN,
  passwordClasses,
  passwordEntropyBits,
  type PasswordOptions,
} from '~/crypto';
import { useCopy } from '~/hooks/useClipboard';

import {
  entropyToStrengthLevel,
  type GeneratorMode,
  type GeneratorSettings,
  rememberedSettings,
  rememberSettings,
  SEPARATORS,
} from './common';

type Props = {
  onUse?: (secret: string) => void;
};

type ClassKey = 'upper' | 'lower' | 'digits' | 'symbols';

const CLASS_ROWS: { key: ClassKey; title: string; description: string }[] = [
  { key: 'upper', title: 'generatorUppercase', description: 'generatorUppercaseHint' },
  { key: 'lower', title: 'generatorLowercase', description: 'generatorLowercaseHint' },
  { key: 'digits', title: 'generatorDigits', description: 'generatorDigitsHint' },
  { key: 'symbols', title: 'generatorSymbols', description: 'generatorSymbolsHint' },
];

const LEGEND: { label: string; colour: (theme: Theme) => string }[] = [
  { label: 'generatorLegendLetters', colour: (theme) => theme.palette.text.primary },
  { label: 'generatorLegendDigits', colour: (theme) => theme.palette.secret.digit },
  { label: 'generatorLegendSymbols', colour: (theme) => theme.palette.secret.symbol },
];

type SliderRowProps = {
  title: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
};

const SliderRow = ({ title, value, min, max, onChange }: SliderRowProps) => (
  <ListItem sx={{ px: 2, py: 1.5, display: 'block' }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography fontWeight={500}>{title}</Typography>
      <Typography component="output" variant="body2" fontWeight={500}>
        {value}
      </Typography>
    </Stack>
    <Slider
      aria-label={title}
      min={min}
      max={max}
      value={value}
      onChange={(_, next) => onChange(next)}
    />
  </ListItem>
);

const generate = (settings: GeneratorSettings, wordlist: readonly string[] | undefined) =>
  settings.mode === 'password'
    ? generatePassword(settings.password)
    : wordlist
      ? generatePassphrase(settings.passphrase, wordlist)
      : '';

export const PasswordGenerator = ({ onUse }: Props) => {
  const { t } = useTranslation();
  const { copy, result, clearSeconds, dismiss } = useCopy();
  const [settings, setSettings] = useState<GeneratorSettings>(rememberedSettings);
  const [wordlist, setWordlist] = useState<string[]>();
  const [wordlistFailed, setWordlistFailed] = useState(false);
  const [output, setOutput] = useState(() => generate(settings, undefined));
  const { mode, password: passwordOptions, passphrase: passphraseOptions } = settings;

  const update = (next: GeneratorSettings) => {
    rememberSettings(next);
    setSettings(next);
    setOutput(generate(next, wordlist));
  };
  const updatePassword = (changes: Partial<PasswordOptions>) =>
    update({ ...settings, password: { ...passwordOptions, ...changes } });
  const updatePassphrase = (changes: Partial<PassphraseOptions>) =>
    update({ ...settings, passphrase: { ...passphraseOptions, ...changes } });

  const needsWordlist = mode === 'passphrase' && !wordlist;
  useEffect(() => {
    if (!needsWordlist) return;
    let current = true;
    loadWordlist().then(
      (words) => {
        if (!current) return;
        setWordlist(words);
        setOutput(generate(rememberedSettings(), words));
      },
      () => current && setWordlistFailed(true),
    );
    return () => {
      current = false;
    };
  }, [needsWordlist]);

  const bits =
    mode === 'password'
      ? passwordEntropyBits(passwordOptions)
      : wordlist
        ? passphraseEntropyBits(passphraseOptions, wordlist.length)
        : 0;
  const enabledClasses = passwordClasses(passwordOptions).length;

  return (
    <Box>
      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
        <Box
          role="group"
          aria-label={t(
            mode === 'password' ? 'generatorOutputPassword' : 'generatorOutputPassphrase',
          )}
          aria-live="polite"
          sx={{
            minHeight: 64,
            display: 'flex',
            alignItems: 'center',
            wordBreak: 'break-all',
            fontSize: { xs: '1.25rem', lg: '2.5rem' },
            '& .MuiTypography-secret': { fontSize: 'inherit' },
          }}
        >
          {wordlistFailed && !wordlist ? (
            <Alert severity="error" sx={{ width: '100%' }}>
              {t('generatorWordlistFailed')}
            </Alert>
          ) : (
            <SecretText value={output} label={t('fieldPassword')} revealed hideToggle />
          )}
        </Box>
        <Stack direction="row" alignItems="center" gap={1} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {bits > 0 && t('generatorBits', { bits: Math.round(bits) })}
          </Typography>
          <Tooltip title={t('generatorAgain')}>
            <IconButton
              aria-label={t('generatorAgain')}
              onClick={() => setOutput(generate(settings, wordlist))}
            >
              <RefreshRounded />
            </IconButton>
          </Tooltip>
          <AppButton
            variant={onUse ? 'outlined' : 'contained'}
            startIcon={<ContentCopyRounded />}
            disabled={!output}
            onClick={() => copy(output)}
          >
            {t('generatorCopy')}
          </AppButton>
          {onUse && (
            <AppButton
              startIcon={<CheckRounded />}
              disabled={!output}
              onClick={() => onUse(output)}
            >
              {t('generatorUse')}
            </AppButton>
          )}
        </Stack>
        <StrengthMeter level={entropyToStrengthLevel(bits)} label={t('generatorStrength')} />
      </Paper>

      <Stack direction="row" gap={2} sx={{ mt: 1, px: 0.5 }} aria-hidden="true">
        {LEGEND.map(({ label, colour }) => (
          <Stack key={label} direction="row" alignItems="center" gap={0.75}>
            <Box
              sx={(theme) => ({
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: colour(theme),
              })}
            />
            <Typography variant="caption" color="text.secondary">
              {t(label)}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Paper variant="outlined" sx={{ mt: 3 }}>
        <Box sx={{ p: 2, pb: 0.5 }}>
          <ToggleButtonGroup
            exclusive
            fullWidth
            color="primary"
            size="small"
            aria-label={t('generatorType')}
            value={mode}
            onChange={(_, next: GeneratorMode | null) => {
              if (next) update({ ...settings, mode: next });
            }}
          >
            <ToggleButton value="password" sx={{ gap: 1 }}>
              <PasswordRounded fontSize="small" />
              {t('generatorPassword')}
            </ToggleButton>
            <ToggleButton value="passphrase" sx={{ gap: 1 }}>
              <NotesRounded fontSize="small" />
              {t('generatorPassphrase')}
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {mode === 'password' ? (
          <List disablePadding>
            <SliderRow
              title={t('generatorLength')}
              min={PASSWORD_LENGTH_MIN}
              max={PASSWORD_LENGTH_MAX}
              value={passwordOptions.length}
              onChange={(length) => updatePassword({ length })}
            />
            {CLASS_ROWS.map(({ key, title, description }) => (
              <SettingRow
                key={key}
                title={t(title)}
                description={t(description)}
                action={
                  <Switch
                    checked={passwordOptions[key]}
                    disabled={passwordOptions[key] && enabledClasses === 1}
                    onChange={(event) => updatePassword({ [key]: event.target.checked })}
                    slotProps={{ input: { role: 'switch', 'aria-label': t(title) } }}
                  />
                }
              />
            ))}
            <SettingRow
              title={t('generatorAvoidSimilar')}
              description={t('generatorAvoidSimilarHint')}
              action={
                <Switch
                  checked={passwordOptions.avoidAmbiguous}
                  onChange={(event) => updatePassword({ avoidAmbiguous: event.target.checked })}
                  slotProps={{
                    input: { role: 'switch', 'aria-label': t('generatorAvoidSimilar') },
                  }}
                />
              }
            />
          </List>
        ) : (
          <List disablePadding>
            <SliderRow
              title={t('generatorWords')}
              min={PASSPHRASE_WORDS_MIN}
              max={PASSPHRASE_WORDS_MAX}
              value={passphraseOptions.words}
              onChange={(words) => updatePassphrase({ words })}
            />
            <ListItem sx={{ px: 2, py: 1.5 }}>
              <AppTextField
                select
                fullWidth
                label={t('generatorSeparator')}
                value={passphraseOptions.separator}
                onChange={(event) => updatePassphrase({ separator: event.target.value })}
              >
                {SEPARATORS.map(({ value, label }) => (
                  <MenuItem key={label} value={value}>
                    {t(label)}
                  </MenuItem>
                ))}
              </AppTextField>
            </ListItem>
            <SettingRow
              title={t('generatorCapitalize')}
              action={
                <Switch
                  checked={passphraseOptions.capitalize}
                  onChange={(event) => updatePassphrase({ capitalize: event.target.checked })}
                  slotProps={{ input: { role: 'switch', 'aria-label': t('generatorCapitalize') } }}
                />
              }
            />
            <SettingRow
              title={t('generatorIncludeNumber')}
              action={
                <Switch
                  checked={passphraseOptions.includeNumber}
                  onChange={(event) => updatePassphrase({ includeNumber: event.target.checked })}
                  slotProps={{
                    input: { role: 'switch', 'aria-label': t('generatorIncludeNumber') },
                  }}
                />
              }
            />
          </List>
        )}
      </Paper>

      <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 2 }}>
        {t('generatorLocalNote')}
      </Typography>

      <AppSnackbar
        open={!!result}
        severity={result === 'failed' ? 'error' : 'success'}
        onClose={dismiss}
      >
        {result === 'failed' ? t('copyFailed') : t('copiedClears', { seconds: clearSeconds })}
      </AppSnackbar>
    </Box>
  );
};

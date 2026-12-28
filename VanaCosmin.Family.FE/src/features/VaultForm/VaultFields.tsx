import { CheckRounded } from '@mui/icons-material';
import { Box, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AppTextField } from '~/components/AppTextField';
import { VAULT_TILE_ICONS } from '~/components/VaultTile';
import { VAULT_ICONS } from '~/hooks/useVaultSummaries';

import { VAULT_COLOURS, VAULT_ICON_LABELS, type VaultFormValues } from './common';

type Props = {
  control: Control<VaultFormValues>;
  disabled?: boolean;
};

export const VaultFields = ({ control, disabled = false }: Props) => {
  const { t } = useTranslation();

  return (
    <Stack spacing={2.5}>
      <Controller
        name="name"
        control={control}
        render={({ field, fieldState }) => (
          <AppTextField
            {...field}
            label={t('vaultName')}
            required
            fullWidth
            autoFocus
            autoComplete="off"
            disabled={disabled}
            error={!!fieldState.error}
            helperText={
              fieldState.error?.message ? t(fieldState.error.message) : t('vaultNameHint')
            }
          />
        )}
      />

      <Controller
        name="hue"
        control={control}
        render={({ field }) => (
          <Box>
            <Typography
              variant="caption"
              color="text.secondary"
              component="p"
              id="vault-colour"
              sx={{ mb: 1 }}
            >
              {t('vaultColour')}
            </Typography>
            <Stack
              direction="row"
              flexWrap="wrap"
              gap={1}
              role="radiogroup"
              aria-labelledby="vault-colour"
            >
              {VAULT_COLOURS.map(({ hue, label }) => {
                const checked = field.value === hue;
                return (
                  <Box
                    key={hue}
                    component="label"
                    data-hue={hue}
                    sx={(theme) => ({
                      width: 36,
                      height: 36,
                      borderRadius: '10px',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: disabled ? 'default' : 'pointer',
                      color: '#fff',
                      bgcolor: theme.palette.hues[hue],
                      outline: checked ? `3px solid ${theme.palette.text.primary}` : 'none',
                      outlineOffset: 2,
                      '&:has(input:focus-visible)': {
                        outline: `3px solid ${theme.palette.primary.main}`,
                      },
                    })}
                  >
                    <input
                      type="radio"
                      name={field.name}
                      value={hue}
                      checked={checked}
                      disabled={disabled}
                      aria-label={t(label)}
                      onChange={() => field.onChange(hue)}
                      onBlur={field.onBlur}
                      style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
                    />
                    {checked && <CheckRounded aria-hidden="true" sx={{ fontSize: 20 }} />}
                  </Box>
                );
              })}
            </Stack>
          </Box>
        )}
      />

      <Controller
        name="icon"
        control={control}
        render={({ field }) => (
          <Box>
            <Typography
              variant="caption"
              color="text.secondary"
              component="p"
              id="vault-icon"
              sx={{ mb: 1 }}
            >
              {t('vaultIcon')}
            </Typography>
            <ToggleButtonGroup
              exclusive
              value={field.value}
              onChange={(_event, value: string | null) => value && field.onChange(value)}
              aria-labelledby="vault-icon"
              disabled={disabled}
              sx={{ flexWrap: 'wrap' }}
            >
              {VAULT_ICONS.map((icon) => {
                const Icon = VAULT_TILE_ICONS[icon];
                return (
                  <Tooltip key={icon} title={t(VAULT_ICON_LABELS[icon])}>
                    <ToggleButton
                      value={icon}
                      aria-label={t(VAULT_ICON_LABELS[icon])}
                      sx={{ width: 44 }}
                    >
                      <Icon />
                    </ToggleButton>
                  </Tooltip>
                );
              })}
            </ToggleButtonGroup>
          </Box>
        )}
      />
    </Stack>
  );
};

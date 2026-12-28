import { Box, Stack, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';

export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

type Props = {
  level: StrengthLevel;
  hint?: string;
  label?: string;
};

const LABELS = ['strengthEmpty', 'strengthWeak', 'strengthFair', 'strengthGood', 'strengthStrong'];

const SEGMENT_COLOURS: Record<StrengthLevel, (theme: Theme) => string> = {
  0: (theme) => theme.palette.action.disabled,
  1: (theme) => theme.palette.error.main,
  2: (theme) => theme.palette.warning.main,
  3: (theme) => theme.palette.primary.main,
  4: (theme) => theme.palette.success.main,
};

export const StrengthMeter = ({ level, hint, label }: Props) => {
  const { t } = useTranslation();
  const text = t(LABELS[level]);

  return (
    <Box>
      <Box
        role="meter"
        aria-label={label ?? t('strengthMeterLabel')}
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={level}
        aria-valuetext={text}
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 0.5,
          mx: 1.75,
          mt: 1.25,
        }}
      >
        {[1, 2, 3, 4].map((segment) => (
          <Box
            key={segment}
            data-filled={segment <= level}
            sx={(theme) => ({
              height: 4,
              borderRadius: 0.5,
              bgcolor:
                segment <= level ? SEGMENT_COLOURS[level](theme) : theme.palette.action.disabled,
            })}
          />
        ))}
      </Box>
      <Stack
        direction="row"
        justifyContent="space-between"
        spacing={1.5}
        sx={{ mx: 1.75, mt: 0.75 }}
      >
        <Typography variant="caption" color="text.primary" fontWeight={500} aria-hidden="true">
          {text}
        </Typography>
        {hint && (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        )}
      </Stack>
    </Box>
  );
};

import { VisibilityOffRounded, VisibilityRounded } from '@mui/icons-material';
import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { charKind } from './common';

type Props = {
  value: string;
  label: string;
  revealed?: boolean;
  onRevealedChange?: (revealed: boolean) => void;
  maskLength?: number;
  hideToggle?: boolean;
};

export const SecretText = ({
  value,
  label,
  revealed: revealedProp,
  onRevealedChange,
  maskLength = 12,
  hideToggle = false,
}: Props) => {
  const { t } = useTranslation();
  const [revealedState, setRevealedState] = useState(false);
  const revealed = revealedProp ?? revealedState;

  const toggle = () => {
    setRevealedState(!revealed);
    onRevealedChange?.(!revealed);
  };

  const toggleLabel = t(revealed ? 'secretHide' : 'secretShow', { label });

  return (
    <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0 }}>
      {revealed ? (
        <Typography variant="secret" sx={{ flex: 1, minWidth: 0 }}>
          {Array.from(value).map((char, index) => {
            const kind = charKind(char);
            return (
              <Box
                // eslint-disable-next-line react-x/no-array-index-key
                key={index}
                component="span"
                data-kind={kind}
                sx={{
                  color: (theme) =>
                    kind === 'digit'
                      ? theme.palette.secret.digit
                      : kind === 'symbol'
                        ? theme.palette.secret.symbol
                        : undefined,
                }}
              >
                {char}
              </Box>
            );
          })}
        </Typography>
      ) : (
        <Typography
          variant="secret"
          role="img"
          aria-label={t('secretHidden', { label })}
          sx={{ flex: 1, letterSpacing: '0.12em', fontWeight: 400 }}
        >
          {'•'.repeat(maskLength)}
        </Typography>
      )}
      {!hideToggle && (
        <Tooltip title={toggleLabel}>
          <IconButton aria-label={toggleLabel} aria-pressed={revealed} onClick={toggle}>
            {revealed ? <VisibilityOffRounded /> : <VisibilityRounded />}
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );
};

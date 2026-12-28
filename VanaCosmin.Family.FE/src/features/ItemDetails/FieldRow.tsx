import { ContentCopyRounded } from '@mui/icons-material';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type Props = {
  label: string;
  children: ReactNode;
  onCopy?: () => void;
  actions?: ReactNode;
};

export const FieldRow = ({ label, children, onCopy, actions }: Props) => {
  const { t } = useTranslation();
  const copyLabel = t('copyField', { label });

  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        py: 1.25,
        borderBottom: `1px solid ${theme.palette.tint.hairline}`,
      })}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" component="div">
          {label}
        </Typography>
        <Box sx={{ overflowWrap: 'anywhere' }}>{children}</Box>
      </Box>
      {actions}
      {onCopy && (
        <Tooltip title={copyLabel}>
          <IconButton aria-label={copyLabel} onClick={onCopy}>
            <ContentCopyRounded />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
};

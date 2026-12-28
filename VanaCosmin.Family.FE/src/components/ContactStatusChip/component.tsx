import {
  FingerprintRounded,
  GppBadRounded,
  HelpOutlineRounded,
  VerifiedUserRounded,
} from '@mui/icons-material';
import { Chip } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';

export type ContactStatus = 'verified' | 'notCompared' | 'changed' | 'rejected';

const STYLES = {
  verified: {
    icon: VerifiedUserRounded,
    label: 'contactStatusVerified',
    sx: (theme: Theme) => ({
      bgcolor: theme.palette.tint.success50,
      color: theme.palette.textSafe.success,
    }),
  },
  notCompared: {
    icon: HelpOutlineRounded,
    label: 'contactStatusNotCompared',
    sx: (theme: Theme) => ({
      bgcolor: 'transparent',
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.secondary,
    }),
  },
  changed: {
    icon: GppBadRounded,
    label: 'contactStatusChanged',
    sx: (theme: Theme) => ({
      bgcolor: theme.palette.tint.error50,
      color: theme.palette.textSafe.error,
    }),
  },
  rejected: {
    icon: FingerprintRounded,
    label: 'contactStatusRejected',
    sx: (theme: Theme) => ({
      bgcolor: theme.palette.tint.error50,
      color: theme.palette.textSafe.error,
    }),
  },
} as const;

export const ContactStatusChip = ({ status }: { status: ContactStatus }) => {
  const { t } = useTranslation();
  const { icon: Icon, label, sx } = STYLES[status];

  return (
    <Chip
      size="small"
      icon={<Icon />}
      label={t(label)}
      data-status={status}
      sx={(theme) => ({
        ...sx(theme),
        height: 24,
        borderRadius: '8px',
        fontWeight: 500,
        '& .MuiChip-icon': { color: 'inherit', fontSize: 15 },
      })}
    />
  );
};

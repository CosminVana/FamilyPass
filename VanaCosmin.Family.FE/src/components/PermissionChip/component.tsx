import { AdminPanelSettingsRounded, EditRounded, VisibilityRounded } from '@mui/icons-material';
import { Chip } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { useTranslation } from 'react-i18next';

export type VaultPermission = 'view' | 'edit' | 'manage';

const STYLES = {
  view: {
    icon: VisibilityRounded,
    label: 'permissionView',
    sx: (theme: Theme) => ({
      bgcolor: 'transparent',
      border: `1px solid ${theme.palette.divider}`,
      color: theme.palette.text.secondary,
    }),
  },
  edit: {
    icon: EditRounded,
    label: 'permissionEdit',
    sx: (theme: Theme) => ({ bgcolor: theme.palette.tint.grey, color: theme.palette.text.primary }),
  },
  manage: {
    icon: AdminPanelSettingsRounded,
    label: 'permissionManage',
    sx: (theme: Theme) => ({
      bgcolor: theme.palette.tint.sky100,
      color: theme.palette.textSafe.info,
    }),
  },
} as const;

export const PermissionChip = ({ permission }: { permission: VaultPermission }) => {
  const { t } = useTranslation();
  const { icon: Icon, label, sx } = STYLES[permission];

  return (
    <Chip
      size="small"
      icon={<Icon />}
      label={t(label)}
      data-permission={permission}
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

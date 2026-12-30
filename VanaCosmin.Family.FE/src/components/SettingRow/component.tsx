import { ChevronRightRounded, OpenInNewRounded } from '@mui/icons-material';
import { Box, ListItem, ListItemButton, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

type Props = {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  value?: ReactNode;
  to?: string;
  newTab?: boolean;
  action?: ReactNode;
  danger?: boolean;
};

export const SettingRow = ({
  title,
  description,
  icon,
  value,
  to,
  newTab,
  action,
  danger,
}: Props) => {
  const body = (
    <>
      {icon && (
        <Box
          aria-hidden="true"
          sx={{ display: 'flex', color: danger ? 'textSafe.error' : 'text.secondary' }}
        >
          {icon}
        </Box>
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={500} color={danger ? 'textSafe.error' : 'text.primary'}>
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        )}
      </Box>
      {value && (
        <Typography variant="body2" color="text.secondary" noWrap>
          {value}
        </Typography>
      )}
    </>
  );

  const rowSx = { minHeight: 64, gap: 1.75, px: 2, py: 1.5 };

  if (to) {
    const target = newTab ? { target: '_blank', rel: 'noopener' } : {};
    const Arrow = newTab ? OpenInNewRounded : ChevronRightRounded;
    return (
      <ListItem disablePadding>
        <ListItemButton component={Link} to={to} {...target} sx={rowSx}>
          {body}
          <Arrow aria-hidden="true" sx={{ color: 'text.disabled' }} />
        </ListItemButton>
      </ListItem>
    );
  }

  return (
    <ListItem sx={rowSx}>
      <Stack direction="row" alignItems="center" gap={1.75} sx={{ flex: 1, minWidth: 0 }}>
        {body}
      </Stack>
      {action}
    </ListItem>
  );
};

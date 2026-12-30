import { CreditCardRounded, ErrorOutlineRounded, StickyNote2Rounded } from '@mui/icons-material';
import {
  Box,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { type Hue, hueFor } from '~/theme';

export type ItemType = 'login' | 'note' | 'card';

type Props = {
  title: string;
  subtitle?: string;
  type: ItemType;
  hue?: Hue;
  to: string;
  selected?: boolean;
  label?: ReactNode;
  warning?: string;
  actions?: ReactNode;
  actionsWidth?: number | Partial<Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', number>>;
};

const TYPE_ICONS = {
  note: StickyNote2Rounded,
  card: CreditCardRounded,
} as const;

export const ItemAvatar = ({ title, type, hue }: Pick<Props, 'title' | 'type'> & { hue?: Hue }) => {
  const colour = hue ?? hueFor(title);
  const Icon = type === 'login' ? undefined : TYPE_ICONS[type];
  const initial = Array.from(title.trim())[0]?.toLocaleUpperCase() ?? '?';

  return (
    <Box
      aria-hidden="true"
      data-hue={colour}
      sx={(theme) => ({
        display: 'grid',
        flex: 'none',
        placeItems: 'center',
        width: 40,
        height: 40,
        borderRadius: '12px',
        bgcolor: theme.palette.hues[colour],
        color: theme.palette.common.white,
        fontWeight: 700,
      })}
    >
      {Icon ? <Icon fontSize="small" /> : initial}
    </Box>
  );
};

export const ItemTile = ({
  title,
  subtitle,
  type,
  hue,
  to,
  selected,
  label,
  warning,
  actions,
  actionsWidth,
}: Props) => {
  return (
    <ListItem disablePadding secondaryAction={actions}>
      <ListItemButton
        component={Link}
        to={to}
        selected={selected}
        aria-current={selected ? 'page' : undefined}
        sx={{ minHeight: 68, py: 1.25, ...(actionsWidth !== undefined && { pr: actionsWidth }) }}
      >
        <ListItemAvatar sx={{ minWidth: 56 }}>
          <ItemAvatar title={title} type={type} hue={hue} />
        </ListItemAvatar>
        <ListItemText
          disableTypography
          primary={
            <Stack direction="row" alignItems="center" gap={1} sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap component="span">
                {title}
              </Typography>
              {warning && (
                <ErrorOutlineRounded color="error" fontSize="small" titleAccess={warning} />
              )}
              {label && (
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
                  {label}
                </Box>
              )}
            </Stack>
          }
          secondary={
            (subtitle || label) && (
              <Stack direction="row" alignItems="center" gap={0.75} sx={{ minWidth: 0 }}>
                {label && (
                  <Box component="span" sx={{ display: { xs: 'inline-flex', sm: 'none' } }}>
                    {label}
                  </Box>
                )}
                {subtitle && (
                  <Typography variant="body2" color="text.secondary" noWrap component="span">
                    {subtitle}
                  </Typography>
                )}
              </Stack>
            )
          }
        />
      </ListItemButton>
    </ListItem>
  );
};

import { Box, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';

type Props = {
  title: string;
  description?: ReactNode;
  art?: ReactNode;
  actions?: ReactNode;
  headingLevel?: 'h2' | 'h3';
};

export const EmptyState = ({ title, description, art, actions, headingLevel = 'h2' }: Props) => (
  <Stack component="section" alignItems="center" textAlign="center" sx={{ px: 2, py: 5 }}>
    {art && (
      <Box aria-hidden="true" sx={{ mb: 3, color: 'text.secondary' }}>
        {art}
      </Box>
    )}
    <Typography variant="h5" component={headingLevel}>
      {title}
    </Typography>
    {description && (
      <Typography color="text.secondary" sx={{ mt: 1, maxWidth: '42ch' }}>
        {description}
      </Typography>
    )}
    {actions && (
      <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1.5} sx={{ mt: 3 }}>
        {actions}
      </Stack>
    )}
  </Stack>
);

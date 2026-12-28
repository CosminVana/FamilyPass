import { CheckRounded } from '@mui/icons-material';
import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export type Step = {
  id: string;
  title: string;
  description?: ReactNode;
  done: boolean;
  action?: ReactNode;
};

export const StepList = ({ steps, label }: { steps: Step[]; label: string }) => {
  const { t } = useTranslation();

  return (
    <Box component="ol" aria-label={label} sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {steps.map((step, index) => (
        <Box
          component="li"
          key={step.id}
          data-done={step.done}
          sx={(theme) => ({
            display: 'flex',
            alignItems: 'center',
            gap: 1.75,
            minHeight: 68,
            py: 1.5,
            pl: 2,
            pr: 1.5,
            '& + &': { borderTop: `1px solid ${theme.palette.tint.hairline}` },
          })}
        >
          <Box
            aria-hidden="true"
            sx={(theme) => ({
              display: 'grid',
              placeItems: 'center',
              flex: 'none',
              width: 28,
              height: 28,
              borderRadius: '50%',
              fontSize: 13,
              fontWeight: 700,
              bgcolor: step.done ? theme.palette.success.main : theme.palette.tint.sky100,
              color: step.done ? theme.palette.common.white : theme.palette.primary.dark,
            })}
          >
            {step.done ? <CheckRounded sx={{ fontSize: 18 }} /> : index + 1}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              fontWeight={500}
              sx={
                step.done
                  ? {
                      color: 'text.secondary',
                      textDecoration: 'line-through',
                      textDecorationColor: (theme) => theme.palette.text.disabled,
                    }
                  : undefined
              }
            >
              {step.title}
              <Box component="span" sx={visuallyHidden}>
                {` (${t(step.done ? 'stepDone' : 'stepTodo')})`}
              </Box>
            </Typography>
            {step.description && (
              <Typography variant="body2" color="text.secondary">
                {step.description}
              </Typography>
            )}
          </Box>
          {step.action}
        </Box>
      ))}
    </Box>
  );
};

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const;

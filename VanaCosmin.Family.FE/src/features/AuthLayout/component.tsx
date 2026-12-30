import { ArrowBack, VerifiedUserOutlined } from '@mui/icons-material';
import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { BrandMark } from '~/components/BrandMark';
import { LegalLinks } from '~/components/LegalLinks';

export type AuthStep = {
  current: number;
  total: number;
  name: string;
};

type Props = {
  asideTitle: string;
  asideText: string;
  step?: AuthStep;
  backTo?: string;
  backDisabled?: boolean;
  children: ReactNode;
};

const Brand = ({ inverted = false }: { inverted?: boolean }) => {
  const { t } = useTranslation();
  return (
    <Stack direction="row" alignItems="center" spacing={1.25}>
      <BrandMark inverted={inverted} />
      <Typography component="span" sx={{ fontSize: '1.125rem', fontWeight: 700 }}>
        {t('appName')}
      </Typography>
    </Stack>
  );
};

const StepProgress = ({ current, total, name }: AuthStep) => (
  <Box>
    <Box
      aria-hidden="true"
      sx={{ display: 'grid', gridTemplateColumns: `repeat(${total}, 1fr)`, gap: 0.75 }}
    >
      {Array.from({ length: total }, (_, index) => (
        <Box
          key={index}
          sx={{
            height: 4,
            borderRadius: 0.5,
            bgcolor: index < current ? 'primary.main' : 'action.disabled',
          }}
        />
      ))}
    </Box>
    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
      <Trans
        i18nKey="authStep"
        values={{ current, total, name }}
        components={{ b: <Box component="b" sx={{ color: 'text.primary' }} /> }}
      />
    </Typography>
  </Box>
);

export const AuthLayout = ({
  asideTitle,
  asideText,
  step,
  backTo,
  backDisabled = false,
  children,
}: Props) => {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: 'minmax(360px, 5fr) 7fr' },
      }}
    >
      <Box
        component="aside"
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 4,
          p: 6,
          bgcolor: 'primary.dark',
          color: 'common.white',
        }}
      >
        <Brand inverted />
        <Box>
          <Typography variant="h4" component="h2" sx={{ fontWeight: 700, mb: 2 }}>
            {asideTitle}
          </Typography>
          <Typography sx={{ opacity: 0.9 }}>{asideText}</Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <VerifiedUserOutlined fontSize="small" />
          <Typography variant="body2">{t('authZeroKnowledge')}</Typography>
        </Stack>
      </Box>

      <Box component="main" sx={{ display: 'flex', flexDirection: 'column', px: { xs: 2, sm: 4 } }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minHeight: 64, pt: 1 }}>
          {backTo && (
            <Tooltip title={t('back')}>
              <span>
                <IconButton
                  component={Link}
                  to={backTo}
                  aria-label={t('back')}
                  disabled={backDisabled}
                  edge="start"
                >
                  <ArrowBack />
                </IconButton>
              </span>
            </Tooltip>
          )}
          <Box sx={{ display: { xs: 'block', md: 'none' } }}>
            <Brand />
          </Box>
        </Stack>
        <Box sx={{ width: '100%', maxWidth: 440, mx: 'auto', py: { xs: 2, md: 6 } }}>
          {step && <StepProgress {...step} />}
          {children}
        </Box>
        <Box component="footer" sx={{ mt: 'auto', py: 2 }}>
          <LegalLinks />
        </Box>
      </Box>
    </Box>
  );
};

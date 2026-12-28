import {
  BlockRounded,
  GroupsRounded,
  LockRounded,
  PersonAddAltRounded,
  type SvgIconComponent,
} from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AuthLayout } from '~/features/AuthLayout';
import { SignOutButton } from '~/features/SignOutButton';
import { useAppStateSelector } from '~/store';

const FACTS: { icon: SvgIconComponent; title: string; text: string }[] = [
  { icon: LockRounded, title: 'forgotMasterFactLockedTitle', text: 'forgotMasterFactLockedText' },
  { icon: GroupsRounded, title: 'forgotMasterFactSharedTitle', text: 'forgotMasterFactSharedText' },
  {
    icon: BlockRounded,
    title: 'forgotMasterFactBlockedTitle',
    text: 'forgotMasterFactBlockedText',
  },
  {
    icon: PersonAddAltRounded,
    title: 'forgotMasterFactStartOverTitle',
    text: 'forgotMasterFactStartOverText',
  },
];

export const ForgotMasterPassword = () => {
  const { t } = useTranslation();
  const signedIn = useAppStateSelector((state) => state.auth.status === 'signedIn');

  return (
    <AuthLayout
      asideTitle={t('forgotMasterAsideTitle')}
      asideText={t('forgotMasterAsideText')}
      backTo={signedIn ? '/unlock' : '/login'}
    >
      <Typography variant="h4" component="h1" sx={{ mt: 3, fontWeight: 700 }}>
        {t('forgotMasterTitle')}
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1 }}>
        {t('forgotMasterLead')}
      </Typography>

      <Stack component="ul" spacing={2} sx={{ listStyle: 'none', m: 0, mt: 3, p: 0 }}>
        {FACTS.map(({ icon: Icon, title, text }) => (
          <Stack key={title} component="li" direction="row" spacing={1.5} alignItems="flex-start">
            <Icon aria-hidden="true" color="primary" sx={{ mt: '2px' }} />
            <Box>
              <Typography variant="subtitle2" component="p">
                {t(title)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t(text)}
              </Typography>
            </Box>
          </Stack>
        ))}
      </Stack>

      <Stack spacing={1} sx={{ mt: 4 }}>
        {signedIn ? (
          <>
            <Button component={Link} to="/unlock" variant="contained" size="large" fullWidth>
              {t('tryAgain')}
            </Button>
            <SignOutButton variant="text" fullWidth />
          </>
        ) : (
          <Button component={Link} to="/login" variant="contained" size="large" fullWidth>
            {t('backToSignIn')}
          </Button>
        )}
      </Stack>
    </AuthLayout>
  );
};

import { BlockRounded, FingerprintRounded, GppBadRounded } from '@mui/icons-material';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Fingerprint } from '~/components/Fingerprint';
import type { ResolvedPerson } from '~/hooks/useContacts';

import { changeText } from './changeText';
import { formatPinDate, personName } from './common';

type Props = {
  person: ResolvedPerson;
  compareTo: string;
  notNowTo: string;
};

export const KeyChangedWarning = ({ person, compareTo, notNowTo }: Props) => {
  const { t } = useTranslation();
  const name = personName(person, t('personUnknown'));
  const pin = person.previousPin;
  const text = changeText(person.change);
  const fingerprintLabel =
    (person.change ?? 'keys') === 'keys' ? 'keyChangedNewFingerprint' : 'verifyKeyFingerprintLabel';
  const details = { name, email: person.email ?? name, before: pin?.email ?? name };
  const previousDate = formatPinDate(pin?.trust === 'verified' ? pin.verifiedAt : pin?.pinnedAt);

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack gap={2.5}>
        <Stack
          alignItems="center"
          gap={1.5}
          sx={(theme) => ({
            p: 2.5,
            borderRadius: 1,
            bgcolor: theme.palette.tint.error50,
            color: theme.palette.textSafe.error,
            textAlign: 'center',
          })}
        >
          <GppBadRounded aria-hidden="true" sx={{ fontSize: 48 }} />
          <Typography component="h2" variant="h6" color="inherit">
            {t(text.title, details)}
          </Typography>
        </Stack>

        <Typography>{t(text.explanation, details)}</Typography>

        <Stack direction="row" gap={1.5} alignItems="flex-start">
          <BlockRounded aria-hidden="true" sx={{ color: 'textSafe.error', mt: 0.25 }} />
          <Typography fontWeight={500}>{t('keyChangedBlocked', { name })}</Typography>
        </Stack>

        <Box>
          <Typography variant="subtitle2" component="p" sx={{ mb: 1 }}>
            {t(fingerprintLabel, { name })}
          </Typography>
          <Fingerprint value={person.fingerprint} label={t(fingerprintLabel, { name })} />
          {previousDate && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {pin?.trust === 'verified'
                ? t('keyChangedPreviousVerified', { date: previousDate })
                : t('keyChangedPreviousPinned', { date: previousDate })}
            </Typography>
          )}
        </Box>

        <Typography variant="body2" color="text.secondary">
          {t(text.advice, details)}
        </Typography>

        <Stack direction={{ xs: 'column-reverse', sm: 'row' }} justifyContent="flex-end" gap={1.5}>
          <Button component={Link} to={notNowTo}>
            {t('keyChangedNotNow')}
          </Button>
          <Button
            variant="contained"
            component={Link}
            to={compareTo}
            startIcon={<FingerprintRounded />}
          >
            {t('keyChangedCompare')}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
};

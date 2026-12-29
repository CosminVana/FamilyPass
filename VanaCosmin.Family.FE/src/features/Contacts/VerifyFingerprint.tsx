import { CheckCircleRounded, VerifiedUserRounded } from '@mui/icons-material';
import { Alert, AlertTitle, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Fingerprint } from '~/components/Fingerprint';
import { markVerified, rejectFingerprint, type ResolvedPerson } from '~/hooks/useContacts';
import { useAppDispatch } from '~/store';

import { changeText } from './changeText';
import { formatPinDate, personName } from './common';
import { PersonHeader } from './PersonHeader';

type Outcome = 'idle' | 'saving' | 'verified' | 'mismatch' | 'saveFailed';

type Props = {
  person: ResolvedPerson;
  onChange: (person: ResolvedPerson) => void;
  doneTo: string;
};

export const VerifyFingerprint = ({ person, onChange, doneTo }: Props) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [outcome, setOutcome] = useState<Outcome>('idle');
  const [reported, setReported] = useState(true);
  const name = personName(person, t('personUnknown'));
  const previousDate = formatPinDate(
    person.previousPin?.verifiedAt ?? person.previousPin?.pinnedAt,
  );
  const change = changeText(person.change);

  const verify = async () => {
    setOutcome('saving');
    try {
      await dispatch(markVerified(person));
      onChange({ ...person, state: 'verifiedMatch' });
      setOutcome('verified');
    } catch {
      setOutcome('saveFailed');
    }
  };

  const reject = async () => {
    setOutcome('saving');
    try {
      const result = await dispatch(rejectFingerprint(person));
      setReported(result.reported);
      onChange({ ...person, state: 'rejected' });
      setOutcome('mismatch');
    } catch {
      setOutcome('saveFailed');
    }
  };

  const done = (
    <Button variant="contained" component={Link} to={doneTo} sx={{ alignSelf: 'flex-end' }}>
      {t('verifyKeyDone')}
    </Button>
  );

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack gap={2.5}>
        <PersonHeader person={person} />

        {outcome === 'verified' && (
          <>
            <Alert severity="success" icon={<CheckCircleRounded />}>
              <AlertTitle>{t('verifyKeyVerifiedTitle')}</AlertTitle>
              {t('verifyKeyVerifiedText', { name })}
            </Alert>
            {done}
          </>
        )}

        {outcome === 'mismatch' && (
          <>
            <Alert severity="error">
              <AlertTitle>{t('verifyKeyMismatchTitle', { name })}</AlertTitle>
              {t('verifyKeyMismatchText', { name })}
              {!reported && (
                <Box component="span" sx={{ display: 'block', mt: 1 }}>
                  {t('verifyKeyMismatchNotReported')}
                </Box>
              )}
            </Alert>
            {done}
          </>
        )}

        {(outcome === 'idle' || outcome === 'saving' || outcome === 'saveFailed') && (
          <>
            {person.state === 'changed' && (
              <Alert severity="warning">
                {t(previousDate ? change.compareDated : change.compare, {
                  name,
                  date: previousDate,
                  email: person.email ?? name,
                  before: person.previousPin?.email ?? name,
                })}
              </Alert>
            )}
            {person.state === 'rejected' && (
              <Alert severity="error">{t('verifyKeyRejectedBefore', { name })}</Alert>
            )}
            {person.state === 'verifiedMatch' && (
              <Alert severity="success" icon={<VerifiedUserRounded />}>
                {t('verifyKeyAlreadyVerified', { name })}
              </Alert>
            )}

            <Typography>{t('verifyKeyInstruction', { name })}</Typography>
            <Fingerprint
              value={person.fingerprint}
              label={t('verifyKeyFingerprintLabel', { name })}
            />
            <Typography variant="body2" color="text.secondary">
              {t('verifyKeyExplanation', { name })}
            </Typography>
            {person.state === 'match' && (
              <Typography variant="body2" color="text.secondary">
                {t('verifyKeySkipNote', { name })}
              </Typography>
            )}

            {outcome === 'saveFailed' && <Alert severity="error">{t('verifyKeySaveFailed')}</Alert>}

            <Stack
              direction={{ xs: 'column-reverse', sm: 'row' }}
              justifyContent="flex-end"
              gap={1.5}
            >
              <Button
                variant="outlined"
                color="error"
                disabled={outcome === 'saving'}
                onClick={reject}
              >
                {t('verifyKeyNoMatch')}
              </Button>
              <Button
                variant="contained"
                startIcon={<VerifiedUserRounded />}
                disabled={outcome === 'saving'}
                onClick={verify}
              >
                {t('verifyKeyMarkVerified')}
              </Button>
            </Stack>
          </>
        )}
      </Stack>
    </Paper>
  );
};

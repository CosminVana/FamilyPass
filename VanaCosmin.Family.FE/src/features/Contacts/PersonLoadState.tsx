import { Alert, AlertTitle, Button, CircularProgress, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';

import type { PersonLoad } from './usePerson';

type Props = {
  load: Exclude<PersonLoad, { status: 'found' }>;
  onRetry: () => void;
};

export const PersonLoadState = ({ load, onRetry }: Props) => {
  const { t } = useTranslation();

  switch (load.status) {
    case 'loading':
      return (
        <Stack alignItems="center" sx={{ py: 6 }}>
          <CircularProgress aria-label={t('loading')} />
        </Stack>
      );
    case 'notFound':
      return <Alert severity="info">{t('personNotFound')}</Alert>;
    case 'untrusted':
      return (
        <Alert severity="error">
          <AlertTitle>{t('personUntrustedTitle')}</AlertTitle>
          {t('personUntrustedText')}
        </Alert>
      );
    case 'contactsUnreadable':
      return (
        <Alert severity="error">
          <AlertTitle>{t('contactsUnreadableTitle')}</AlertTitle>
          {t('contactsUnreadableText')}
        </Alert>
      );
    default:
      return (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={onRetry}>
              {t('tryAgain')}
            </Button>
          }
        >
          {t('personLoadFailed')}
        </Alert>
      );
  }
};

import { Alert, Button, Snackbar } from '@mui/material';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import {
  clearLeftBehind,
  dismissLeftBehind,
  isCopyLeftBehind,
  subscribeLeftBehind,
} from '~/hooks/useClipboard';

export const ClipboardNotice = () => {
  const { t } = useTranslation();
  const open = useSyncExternalStore(subscribeLeftBehind, isCopyLeftBehind);

  return (
    <Snackbar open={open}>
      <Alert
        severity="warning"
        sx={{ width: '100%' }}
        action={
          <>
            <Button color="inherit" size="small" onClick={() => void clearLeftBehind()}>
              {t('clipboardClearNow')}
            </Button>
            <Button color="inherit" size="small" onClick={dismissLeftBehind}>
              {t('close')}
            </Button>
          </>
        }
      >
        {t('clipboardNotCleared')}
      </Alert>
    </Snackbar>
  );
};

import { Alert, Button } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { acceptRevision, type ItemRevision } from '~/hooks/useSeenItems';
import { useAppDispatch } from '~/store';

export const OlderVersionAlert = ({ item }: { item: ItemRevision }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');

  const accept = async () => {
    setState('saving');
    try {
      await dispatch(acceptRevision({ id: item.id, revision: item.revision }));
      setState('idle');
    } catch {
      setState('failed');
    }
  };

  return (
    <Alert
      severity="error"
      sx={{ mb: 2 }}
      action={
        <Button
          color="inherit"
          size="small"
          disabled={state === 'saving'}
          onClick={() => void accept()}
        >
          {t('itemOlderAccept')}
        </Button>
      }
    >
      {t('itemOlderText')}
      {state === 'failed' && ` ${t('itemOlderAcceptFailed')}`}
    </Alert>
  );
};

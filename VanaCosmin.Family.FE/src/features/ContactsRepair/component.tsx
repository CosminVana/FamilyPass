import { Alert, AlertTitle, Button } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { type ContactsProblem, repairContacts, useContacts } from '~/hooks/useContacts';
import { useAppDispatch } from '~/store';

const TEXT: Record<ContactsProblem, { title: string; text: string; confirm: string }> = {
  missing: {
    title: 'contactsMissingTitle',
    text: 'contactsMissingText',
    confirm: 'contactsStartOverConfirm',
  },
  unreadable: {
    title: 'contactsUnreadableTitle',
    text: 'contactsDamagedText',
    confirm: 'contactsStartOverConfirm',
  },
  outdated: {
    title: 'contactsOutdatedTitle',
    text: 'contactsOutdatedText',
    confirm: 'contactsUseOlderConfirm',
  },
};

export const ContactsRepair = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { problem } = useContacts();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!problem) return null;

  const { title, text, confirm } = TEXT[problem];
  const action = t(problem === 'outdated' ? 'contactsUseOlder' : 'contactsStartOver');

  const repair = async () => {
    setConfirming(false);
    setBusy(true);
    setFailed(false);
    try {
      await dispatch(repairContacts());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Alert
      severity="error"
      sx={{ m: 2 }}
      action={
        <Button color="inherit" size="small" disabled={busy} onClick={() => setConfirming(true)}>
          {action}
        </Button>
      }
    >
      <AlertTitle>{t(title)}</AlertTitle>
      {t(text)} {t('contactsProblemPaused')} {failed && t('contactsRepairFailed')}
      <ConfirmationDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void repair()}
        confirmBtnLabel={action}
        confirmBtnColor="error"
      >
        {t(confirm)}
      </ConfirmationDialog>
    </Alert>
  );
};

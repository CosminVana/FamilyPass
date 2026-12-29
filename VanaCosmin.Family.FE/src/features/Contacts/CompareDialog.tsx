import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isCompared, type ResolvedPerson } from '~/hooks/useContacts';

import { PersonLoadState } from './PersonLoadState';
import { usePerson } from './usePerson';
import { VerifyFingerprint } from './VerifyFingerprint';

type Props = {
  person: ResolvedPerson;
  onClose: (person: ResolvedPerson) => void;
};

export const CompareDialog = ({ person, onClose }: Props) => {
  const { t } = useTranslation();
  const [current, setCurrent] = useState(person);
  const close = () => onClose(current);

  return (
    <Dialog open onClose={close} maxWidth="sm" fullWidth aria-labelledby="compare-dialog-title">
      <DialogTitle id="compare-dialog-title">{t('screenVerifyKey')}</DialogTitle>
      <DialogContent>
        <VerifyFingerprint person={current} onChange={setCurrent} onDone={close} />
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('close')}</Button>
      </DialogActions>
    </Dialog>
  );
};

type ByIdProps = {
  userId: string;
  onClose: (verified: boolean) => void;
};

export const ComparePersonDialog = ({ userId, onClose }: ByIdProps) => {
  const { t } = useTranslation();
  const { load, retry } = usePerson(userId);

  if (load.status === 'found')
    return (
      <CompareDialog person={load.person} onClose={(person) => onClose(isCompared(person.state))} />
    );
  return (
    <Dialog open onClose={() => onClose(false)} maxWidth="sm" fullWidth>
      <DialogContent>
        <PersonLoadState load={load} onRetry={retry} />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onClose(false)}>{t('close')}</Button>
      </DialogActions>
    </Dialog>
  );
};

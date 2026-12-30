import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useAppDispatch } from '~/store';

import { loadContacts } from './contacts';
import { type ContactsSnapshot, contactsStore } from './contactsStore';
import {
  lookupPerson,
  type PersonResolution,
  type PersonTarget,
  resolvePerson,
} from './resolvePerson';

export function useContacts(): ContactsSnapshot {
  const dispatch = useAppDispatch();
  const snapshot = useSyncExternalStore(contactsStore.subscribe, contactsStore.getSnapshot);

  useEffect(() => {
    if (snapshot.status === 'idle') dispatch(loadContacts()).catch(() => undefined);
  }, [dispatch, snapshot.status]);

  return snapshot;
}

export const keyChangedPath = (userId: string, returnTo: string) =>
  `/people/${encodeURIComponent(userId)}/key-changed?${new URLSearchParams({ returnTo }).toString()}`;

export function usePersonResolver({ pin = true } = {}) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  return useCallback(
    async (target: PersonTarget): Promise<PersonResolution> => {
      const result = await dispatch(pin ? resolvePerson(target) : lookupPerson(target));
      if (
        result.status === 'found' &&
        result.person.state === 'changed' &&
        !result.person.isSelf &&
        contactsStore.takeKeyChangedNotice(result.person.userId)
      ) {
        void navigate(
          keyChangedPath(result.person.userId, `${location.pathname}${location.search}`),
        );
      }
      return result;
    },
    [dispatch, navigate, location.pathname, location.search, pin],
  );
}

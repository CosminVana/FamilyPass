import { useCallback, useEffect, useState } from 'react';

import {
  ContactsError,
  lookupPerson,
  PersonKeysError,
  type ResolvedPerson,
} from '~/hooks/useContacts';
import { useAppDispatch } from '~/store';

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PersonLoad =
  | { status: 'loading' }
  | { status: 'found'; person: ResolvedPerson }
  | { status: 'notFound' }
  | { status: 'untrusted' }
  | { status: 'contactsUnreadable' }
  | { status: 'failed' };

const classify = (error: unknown): PersonLoad => {
  if (error instanceof PersonKeysError) return { status: 'untrusted' };
  if (error instanceof ContactsError && error.reason === 'unreadable')
    return { status: 'contactsUnreadable' };
  return { status: 'failed' };
};

export function usePerson(userId: string) {
  const dispatch = useAppDispatch();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ key: string; load: PersonLoad }>();
  const key = `${userId}#${attempt}`;
  const valid = USER_ID.test(userId);

  useEffect(() => {
    if (!valid) return;
    let current = true;
    dispatch(lookupPerson({ userId }))
      .then((result) => {
        if (current)
          setSettled({
            key,
            load: result.status === 'found' ? { status: 'found', person: result.person } : result,
          });
      })
      .catch((error: unknown) => {
        if (current) setSettled({ key, load: classify(error) });
      });
    return () => {
      current = false;
    };
  }, [dispatch, userId, valid, key]);

  const load: PersonLoad = !valid
    ? { status: 'notFound' }
    : settled?.key === key
      ? settled.load
      : { status: 'loading' };

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const setPerson = useCallback(
    (person: ResolvedPerson) => setSettled({ key, load: { status: 'found', person } }),
    [key],
  );

  return { load, retry, setPerson };
}

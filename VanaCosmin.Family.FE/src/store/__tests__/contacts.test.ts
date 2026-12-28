import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { api, contactsConflict, setupStore } from '~/store';
import { unlockTestKeyRing } from '~/test/crypto';
import { getMockServerAccount } from '~/test/handlers/account';
import { getMockLookups } from '~/test/handlers/users';
import { makeTestPerson, RADU_ID, serveKeyRingAccount, servePeople } from '~/test/people';

beforeEach(async () => {
  await unlockTestKeyRing();
  serveKeyRingAccount();
});
afterEach(() => keyRing.lock());

describe('users and contacts endpoints', () => {
  it('looks people up by email and by ID, without caching (a changed key must show at once)', async () => {
    servePeople(makeTestPerson());
    const store = setupStore({ auth: { status: 'signedIn' } });

    const byEmail = await store.dispatch(api.endpoints.lookupUser.initiate('radu@example.com'));
    const again = await store.dispatch(
      api.endpoints.lookupUser.initiate('radu@example.com', { forceRefetch: true }),
    );
    const byId = await store.dispatch(api.endpoints.userKeys.initiate(RADU_ID));
    const missing = await store.dispatch(api.endpoints.userKeys.initiate(crypto.randomUUID()));

    expect(byEmail.data?.userId).toBe(RADU_ID);
    expect(again.data?.userId).toBe(RADU_ID);
    expect(getMockLookups()).toEqual(['radu@example.com', 'radu@example.com']);
    expect(byId.data?.email).toBe('radu@example.com');
    expect(missing.error).toMatchObject({ status: 404 });
  });

  it('saves contacts with the auth key and returns the new row version', async () => {
    const store = setupStore({ auth: { status: 'signedIn' } });
    const before = getMockServerAccount()!.keys.rowVersion;

    const result = await store.dispatch(
      api.endpoints.updateContacts.initiate({
        encryptedContacts: 'AQID',
        expectedRowVersion: before,
      }),
    );

    expect(result.data?.encryptedContacts).toBe('AQID');
    expect(result.data?.rowVersion).not.toBe(before);
    expect(getMockServerAccount()!.keys.encryptedContacts).toBe('AQID');
  });

  it('gives the server contacts of a 409 through contactsConflict', async () => {
    const store = setupStore({ auth: { status: 'signedIn' } });
    await store.dispatch(
      api.endpoints.updateContacts.initiate({
        encryptedContacts: 'THEIRS',
        expectedRowVersion: getMockServerAccount()!.keys.rowVersion,
      }),
    );

    const stale = await store.dispatch(
      api.endpoints.updateContacts.initiate({
        encryptedContacts: 'MINE',
        expectedRowVersion: 'old',
      }),
    );

    expect(stale.error).toMatchObject({ status: 409 });
    expect(contactsConflict(stale.error)).toEqual({
      encryptedContacts: 'THEIRS',
      rowVersion: getMockServerAccount()!.keys.rowVersion,
    });
    expect(contactsConflict({ status: 400, data: { errors: {} } })).toBeUndefined();
    expect(contactsConflict(new Error('x'))).toBeUndefined();
  });
});

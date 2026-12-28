import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { type AccountKeysResponse, setupStore, type VaultMemberResponse } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_OTHER_USER_ID, TEST_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockVaultMembers } from '~/test/handlers/vaults';
import { makeTestVault } from '~/test/items';
import { server } from '~/test/server';

import { useVaultMemberNames } from '../useVaultMemberNames';

const FORMER_MEMBER_ID = '12345678-90ab-4cde-8f01-234567890abc';

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>{children}</Provider>
);

const member = (
  userId: string,
  email: string,
  displayName: string | null,
): VaultMemberResponse => ({
  userId,
  email,
  displayName,
  permission: 'Edit',
  status: 'Active',
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

beforeEach(async () => {
  await unlockTestKeyRing();
  setMockServerAccount({
    keys: {} as AccountKeysResponse,
    vaults: [makeTestVault({ name: 'Streaming' }).vault],
  });
  setMockVaultMembers(TEST_VAULT_ID, [
    member(TEST_USER_ID, 'me@example.com', 'Me'),
    member(TEST_OTHER_USER_ID, 'ana@example.com', 'Ana Vana'),
    member('cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'radu@example.com', '  '),
  ]);
});

afterEach(() => keyRing.lock());

describe('useVaultMemberNames', () => {
  it('names a member by display name, or email without one, whatever the ID case', async () => {
    const { result } = renderHook(() => useVaultMemberNames(TEST_VAULT_ID), { wrapper });

    await waitFor(() =>
      expect(result.current.nameOf(TEST_OTHER_USER_ID.toUpperCase())).toBe('Ana Vana'),
    );
    expect(result.current.nameOf('cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee')).toBe('radu@example.com');
  });

  it('has no name for a former member', async () => {
    const { result } = renderHook(() => useVaultMemberNames(TEST_VAULT_ID), { wrapper });

    await waitFor(() => expect(result.current.nameOf(TEST_OTHER_USER_ID)).toBe('Ana Vana'));
    expect(result.current.nameOf(FORMER_MEMBER_ID)).toBeUndefined();
  });

  it('has no names when the members fail to load, or when skipped', async () => {
    let requests = 0;
    server.use(
      http.get(`${MOCK_BASE_URL}/vaults/:vaultId/members`, () => {
        requests += 1;
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const failed = renderHook(() => useVaultMemberNames(TEST_VAULT_ID), { wrapper });
    const skipped = renderHook(() => useVaultMemberNames(TEST_VAULT_ID, { skip: true }), {
      wrapper,
    });

    await waitFor(() => expect(requests).toBe(1));
    expect(failed.result.current.nameOf(TEST_OTHER_USER_ID)).toBeUndefined();
    expect(skipped.result.current.nameOf(TEST_OTHER_USER_ID)).toBeUndefined();
  });
});

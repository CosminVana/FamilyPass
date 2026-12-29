import { http, HttpResponse } from 'msw';

import type {
  CreateVaultInput,
  InviteVaultMemberInput,
  UpdateVaultMemberInput,
  VaultMemberResponse,
  VaultResponse,
} from '~/store';

import { MOCK_BASE_URL } from '../__mocks__/constants';
import { getMockServerAccount, setMockServerAccount } from './account';

let members = new Map<string, VaultMemberResponse[]>();
let created: CreateVaultInput[] = [];
let rowVersionCounter = 0;

const nextRowVersion = () => {
  rowVersionCounter += 1;
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setUint32(4, 0x20000 + rowVersionCounter);
  return btoa(String.fromCharCode(...bytes));
};

export const setMockVaultMembers = (vaultId: string, list: VaultMemberResponse[]) => {
  members.set(vaultId.toLowerCase(), list);
};

export const getMockCreatedVaults = () => created;

export const resetMockVaults = () => {
  members = new Map();
  created = [];
  rowVersionCounter = 0;
};

const vaultsOf = () => getMockServerAccount()?.vaults ?? [];

const replaceVaults = (vaults: VaultResponse[]) => {
  const account = getMockServerAccount();
  if (account) setMockServerAccount({ ...account, vaults });
};

const find = (id: unknown) =>
  vaultsOf().find((vault) => vault.id.toLowerCase() === String(id).toLowerCase());

const updateVault = (id: string, change: (vault: VaultResponse) => VaultResponse) =>
  replaceVaults(vaultsOf().map((v) => (v.id === id ? change(v) : v)));

const membersOf = (vaultId: string) => members.get(vaultId.toLowerCase()) ?? [];

const sameId = (a: unknown, b: string) => String(a).toLowerCase() === b.toLowerCase();

export const vaultHandlers = [
  http.get(`${MOCK_BASE_URL}/vaults/:vaultId/members`, ({ params, request }) => {
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    const account = getMockServerAccount();
    const status = new URL(request.url).searchParams.get('status');
    if (status) return HttpResponse.json(membersOf(vault.id).filter((m) => m.status === status));
    return HttpResponse.json(
      members.get(vault.id.toLowerCase()) ?? [
        {
          userId: account?.keys.userId ?? '',
          email: 'me@example.com',
          displayName: null,
          permission: vault.membership.permission,
          status: 'Active',
          invitedByUserId: account?.keys.userId ?? '',
          expiresAt: null,
        },
      ],
    );
  }),

  http.post(`${MOCK_BASE_URL}/vaults`, async ({ request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const body = (await request.json()) as CreateVaultInput;
    if (find(body.id)) return HttpResponse.json({ isValid: false, errors: {} }, { status: 409 });
    created.push(body);
    const userId = getMockServerAccount()?.keys.userId ?? '';
    const vault: VaultResponse = {
      id: body.id,
      type: body.type,
      ownerUserId: body.type === 'Family' ? null : userId,
      ownerFamilyId: body.familyId ?? null,
      encryptedMetadata: body.encryptedMetadata,
      encryptedRoster: body.encryptedRoster,
      rosterVersion: 1,
      currentKeyVersion: 1,
      rotationPending: false,
      memberCount: 1,
      rowVersion: nextRowVersion(),
      membership: {
        permission: 'Manage',
        status: 'Active',
        keyVersion: 1,
        wrapType: 'AccountKey',
        encryptedVaultKey: body.ownVaultKey,
        invitedByUserId: userId,
        grantedByUserId: null,
        grantSignature: null,
        expiresAt: null,
      },
    };
    replaceVaults([...vaultsOf(), vault]);
    return HttpResponse.json(vault, { status: 201 });
  }),

  http.put(`${MOCK_BASE_URL}/vaults/:vaultId/metadata`, async ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    const body = (await request.json()) as { encryptedMetadata: string; rowVersion: string };
    if (body.rowVersion !== vault.rowVersion) {
      return HttpResponse.json(
        {
          isValid: false,
          errors: { Conflict: ['Someone else changed this vault.'] },
          result: vault,
        },
        { status: 409 },
      );
    }
    const updated = {
      ...vault,
      encryptedMetadata: body.encryptedMetadata,
      rowVersion: nextRowVersion(),
    };
    replaceVaults(vaultsOf().map((v) => (v.id === vault.id ? updated : v)));
    return HttpResponse.json(updated);
  }),

  http.delete(`${MOCK_BASE_URL}/vaults/:vaultId`, ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    replaceVaults(vaultsOf().filter((v) => v.id !== vault.id));
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${MOCK_BASE_URL}/vaults/:vaultId/members`, async ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    const body = (await request.json()) as Omit<InviteVaultMemberInput, 'vaultId'>;
    if (body.rosterVersion !== vault.rosterVersion + 1) {
      return HttpResponse.json(
        { isValid: false, errors: { Conflict: ['Roster changed.'] } },
        { status: 409 },
      );
    }
    const invited: VaultMemberResponse = {
      userId: body.userId,
      email: 'invited@example.com',
      displayName: null,
      permission: body.permission,
      status: 'Invited',
      invitedByUserId: getMockServerAccount()?.keys.userId ?? '',
      expiresAt: body.expiresAt,
    };
    members.set(vault.id.toLowerCase(), [...membersOf(vault.id), invited]);
    updateVault(vault.id, (v) => ({
      ...v,
      encryptedRoster: body.encryptedRoster,
      rosterVersion: body.rosterVersion,
      memberCount: v.memberCount + 1,
    }));
    return HttpResponse.json(invited, { status: 201 });
  }),

  http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/members/me`, ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    replaceVaults(vaultsOf().filter((v) => v.id !== vault.id));
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${MOCK_BASE_URL}/vaults/:vaultId/members/me/accept`, ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.status !== 'Invited')
      return HttpResponse.json({ isValid: false, errors: {} }, { status: 400 });
    updateVault(vault.id, (v) => ({ ...v, membership: { ...v.membership, status: 'PendingKey' } }));
    return new HttpResponse(null, { status: 204 });
  }),

  http.put(`${MOCK_BASE_URL}/vaults/:vaultId/members/me/key`, async ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    const body = (await request.json()) as { encryptedVaultKey: string; keyVersion: number };
    updateVault(vault.id, (v) => ({
      ...v,
      membership: {
        ...v.membership,
        wrapType: 'AccountKey',
        encryptedVaultKey: body.encryptedVaultKey,
        grantedByUserId: null,
        grantSignature: null,
      },
    }));
    return new HttpResponse(null, { status: 204 });
  }),

  http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/members/:userId`, async ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    const text = await request.text();
    const roster = text
      ? (JSON.parse(text) as { encryptedRoster: string; rosterVersion: number })
      : null;
    members.set(
      vault.id.toLowerCase(),
      membersOf(vault.id).filter((member) => !sameId(params.userId, member.userId)),
    );
    if (roster) {
      updateVault(vault.id, (v) => ({
        ...v,
        encryptedRoster: roster.encryptedRoster,
        rosterVersion: roster.rosterVersion,
        memberCount: Math.max(1, v.memberCount - 1),
      }));
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.put(`${MOCK_BASE_URL}/vaults/:vaultId/members/:userId`, async ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    const body = (await request.json()) as Omit<UpdateVaultMemberInput, 'vaultId' | 'userId'>;
    if (body.rosterVersion !== vault.rosterVersion + 1) {
      return HttpResponse.json(
        { isValid: false, errors: { Conflict: ['Roster changed.'] } },
        { status: 409 },
      );
    }
    members.set(
      vault.id.toLowerCase(),
      membersOf(vault.id).map((member) =>
        sameId(params.userId, member.userId)
          ? { ...member, permission: body.permission, expiresAt: body.expiresAt }
          : member,
      ),
    );
    updateVault(vault.id, (v) => ({
      ...v,
      encryptedRoster: body.encryptedRoster,
      rosterVersion: body.rosterVersion,
    }));
    return new HttpResponse(null, { status: 204 });
  }),

  http.put(`${MOCK_BASE_URL}/vaults/:vaultId/roster`, async ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    const body = (await request.json()) as { encryptedRoster: string; rosterVersion: number };
    if (body.rosterVersion !== vault.rosterVersion + 1) {
      return HttpResponse.json(
        { isValid: false, errors: { Conflict: ['Roster changed.'] } },
        { status: 409 },
      );
    }
    updateVault(vault.id, (v) => ({ ...v, ...body }));
    return new HttpResponse(null, { status: 204 });
  }),

  http.put(`${MOCK_BASE_URL}/vaults/:vaultId/members/:userId/key`, ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const vault = find(params.vaultId);
    if (!vault) return new HttpResponse(null, { status: 404 });
    if (vault.membership.permission !== 'Manage') return new HttpResponse(null, { status: 403 });
    members.set(
      vault.id.toLowerCase(),
      membersOf(vault.id).map((member) =>
        sameId(params.userId, member.userId) ? { ...member, status: 'Active' as const } : member,
      ),
    );
    return new HttpResponse(null, { status: 204 });
  }),
];

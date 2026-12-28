import { http, HttpResponse } from 'msw';

import type {
  AccountKeysResponse,
  PreferencesResponse,
  ReportActivityInput,
  SessionResponse,
  SessionsSummaryResponse,
  UpdateContactsInput,
  VaultResponse,
} from '~/store';

import { MOCK_BASE_URL } from '../__mocks__/constants';

export interface MockServerAccount {
  keys: AccountKeysResponse;
  vaults: VaultResponse[];
}

let account: MockServerAccount | undefined;

const DEFAULT_MOCK_PREFERENCES: PreferencesResponse = {
  autoLockMinutes: 15,
  clipboardClearSeconds: 30,
};
let preferences = DEFAULT_MOCK_PREFERENCES;

export const setMockServerAccount = (next: MockServerAccount) => {
  account = next;
};

export const setMockPreferences = (next: Partial<PreferencesResponse>) => {
  preferences = { ...DEFAULT_MOCK_PREFERENCES, ...next };
};

export const resetMockServerAccount = () => {
  account = undefined;
  preferences = DEFAULT_MOCK_PREFERENCES;
  sessions = defaultMockSessions();
  activity = [];
  rowVersionCounter = 0;
};

export const getMockServerAccount = () => account;

let activity: ReportActivityInput[] = [];

export const getMockActivity = () => activity;

let rowVersionCounter = 0;

const nextRowVersion = () => {
  rowVersionCounter += 1;
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setUint32(4, 0x10000 + rowVersionCounter);
  return btoa(String.fromCharCode(...bytes));
};

export const setMockServerContacts = (encryptedContacts: string | null) => {
  if (!account) throw new Error('Serve an account first.');
  account = {
    ...account,
    keys: { ...account.keys, encryptedContacts, rowVersion: nextRowVersion() },
  };
};

const defaultMockSessions = (): SessionResponse[] => [
  {
    id: '5e551000-0000-4000-8000-000000000001',
    deviceName: 'Chrome on Windows',
    browser: 'Chrome',
    operatingSystem: 'Windows',
    createdAt: '2026-12-01T09:00:00Z',
    lastUsedAt: '2026-12-15T09:00:00Z',
    isCurrent: true,
    isNewDevice: false,
  },
];
let sessions = defaultMockSessions();

export const setMockSessions = (next: SessionResponse[]) => {
  sessions = next;
};

export const getMockSessions = () => sessions;

const summaryOf = (list: SessionResponse[]): SessionsSummaryResponse => {
  const others = list.filter((s) => !s.isCurrent);
  return {
    total: list.length,
    others: others.length,
    hasNewDevice: others.some((s) => s.isNewDevice),
  };
};

export const accountHandlers = [
  http.get(`${MOCK_BASE_URL}/account/keys`, () =>
    account ? HttpResponse.json(account.keys) : new HttpResponse(null, { status: 404 }),
  ),
  http.get(`${MOCK_BASE_URL}/account/preferences`, () => HttpResponse.json(preferences)),
  http.get(`${MOCK_BASE_URL}/account/sessions`, ({ request }) =>
    new URL(request.url).searchParams.get('summary') === 'true'
      ? HttpResponse.json(summaryOf(sessions))
      : HttpResponse.json(sessions),
  ),
  http.delete(`${MOCK_BASE_URL}/account/sessions/:id`, ({ params, request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    const target = sessions.find((s) => s.id === params.id);
    if (!target) return new HttpResponse(null, { status: 404 });
    if (target.isCurrent) {
      return HttpResponse.json(
        { isValid: false, errors: { SessionId: ['This is the device you are using.'] } },
        { status: 400 },
      );
    }
    sessions = sessions.filter((s) => s.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),
  http.delete(`${MOCK_BASE_URL}/account/sessions`, ({ request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    if (new URL(request.url).searchParams.get('except') !== 'current') {
      return HttpResponse.json({ isValid: false, errors: { Except: ['Bad'] } }, { status: 400 });
    }
    sessions = sessions.filter((s) => s.isCurrent);
    return new HttpResponse(null, { status: 204 });
  }),
  http.put<never, UpdateContactsInput>(`${MOCK_BASE_URL}/account/contacts`, async ({ request }) => {
    if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
    if (!account) return new HttpResponse(null, { status: 401 });
    const { encryptedContacts, expectedRowVersion } = await request.json();
    const current = {
      encryptedContacts: account.keys.encryptedContacts,
      rowVersion: account.keys.rowVersion,
    };
    if (expectedRowVersion !== current.rowVersion) {
      return HttpResponse.json(
        { isValid: false, errors: { Conflict: ['Changed on another device.'] }, result: current },
        { status: 409 },
      );
    }
    setMockServerContacts(encryptedContacts);
    return HttpResponse.json({
      encryptedContacts: account.keys.encryptedContacts,
      rowVersion: account.keys.rowVersion,
    });
  }),
  http.post<never, ReportActivityInput>(
    `${MOCK_BASE_URL}/account/activity`,
    async ({ request }) => {
      if (!request.headers.get('X-Auth-Key')) return new HttpResponse(null, { status: 403 });
      const body = await request.json();
      if (body.action !== 'fingerprintMismatch' || !body.targetUserId) {
        return HttpResponse.json(
          { isValid: false, errors: { Action: ['Not allowed.'] } },
          { status: 400 },
        );
      }
      activity.push(body);
      return new HttpResponse(null, { status: 204 });
    },
  ),
  http.get(`${MOCK_BASE_URL}/vaults`, () => HttpResponse.json(account?.vaults ?? [])),
  http.put<never, { currentPassword: string; newPassword: string }>(
    `${MOCK_BASE_URL}/account/password`,
    async ({ request }) => {
      const { currentPassword, newPassword } = await request.json();

      return !currentPassword || !newPassword
        ? HttpResponse.json({ isValid: false, errors: { '': ['Bad request'] } }, { status: 400 })
        : new HttpResponse(null, { status: 204 });
    },
  ),
];

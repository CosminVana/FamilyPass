import { http, HttpResponse } from 'msw';

import type { RegistrationInput } from '~/store';

import { mockAuth, mockAuthUser, mockStepUpToken } from '../__mocks__/authUserMock';
import { MOCK_BASE_URL } from '../__mocks__/constants';

type Credentials = {
  email: string;
  password: string;
};

const badRequest = () =>
  HttpResponse.json({ isValid: false, errors: { '': ['Bad request'] } }, { status: 400 });

const noSession = () =>
  HttpResponse.json(
    { isValid: false, errors: { '': ['The session is no longer valid. Sign in again.'] } },
    { status: 401 },
  );

export const authHandlers = [
  http.post<never, RegistrationInput>(`${MOCK_BASE_URL}/auth/register`, async ({ request }) => {
    const { email, loginPassword, authKey, keyBundle } = await request.json();

    return !email || !loginPassword || !authKey || !keyBundle?.personalVault
      ? badRequest()
      : new HttpResponse(null, { status: 200 });
  }),
  http.post<never, Credentials>(`${MOCK_BASE_URL}/auth/login`, async ({ request }) => {
    const { email, password } = await request.json();

    return !email || !password ? badRequest() : HttpResponse.json(mockAuth());
  }),
  http.post(`${MOCK_BASE_URL}/auth/refresh`, noSession),
  http.post(`${MOCK_BASE_URL}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  http.post<never, { password: string }>(`${MOCK_BASE_URL}/auth/step-up`, async ({ request }) => {
    const { password } = await request.json();

    return password
      ? HttpResponse.json(mockAuth({ accessToken: mockStepUpToken() }))
      : badRequest();
  }),
  http.post<never, { email: string }>(
    `${MOCK_BASE_URL}/auth/forgot-password`,
    async ({ request }) => {
      const { email } = await request.json();

      return email ? new HttpResponse(null, { status: 202 }) : badRequest();
    },
  ),
  http.post<never, { userId: string; token: string; newPassword: string }>(
    `${MOCK_BASE_URL}/auth/reset-password`,
    async ({ request }) => {
      const { userId, token, newPassword } = await request.json();

      return !userId || !token || !newPassword
        ? badRequest()
        : new HttpResponse(null, { status: 204 });
    },
  ),
  http.get(`${MOCK_BASE_URL}/auth/current-user-details`, () => HttpResponse.json(mockAuthUser())),
  http.post<never, { userId: string; token: string; loginPassword: string }>(
    `${MOCK_BASE_URL}/auth/confirm-email`,
    async ({ request }) => {
      const { userId, token, loginPassword } = await request.json();

      return !userId || !token || !loginPassword
        ? badRequest()
        : new HttpResponse(null, { status: 204 });
    },
  ),
  http.post<never, { email: string }>(
    `${MOCK_BASE_URL}/auth/confirm-email/resend`,
    async ({ request }) => {
      const { email } = await request.json();

      return email ? new HttpResponse(null, { status: 202 }) : badRequest();
    },
  ),
];

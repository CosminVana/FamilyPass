import { Chance } from 'chance';

import type { LoginResponse, UserAccount } from '~/store';

const chance = new Chance();
export const mockAuthUser = (data?: Partial<UserAccount>) => ({
  id: chance.guid({ version: 4 }),
  email: chance.email(),
  roles: ['User'],
  ...data,
});

export const mockAuth = (data?: Partial<LoginResponse>) => ({
  accessToken: 'jwtHeader.payload.signature',
  expiresIn: 600,
  tokenType: 'Bearer',
  ...data,
});

const base64Url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const mockStepUpToken = (stepUpAtMs: number = Date.now()) =>
  `${base64Url({ alg: 'none' })}.${base64Url({ step_up_at: Math.floor(stepUpAtMs / 1000) })}.signature`;

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { ACCOUNTS_FILE, SECRETS_FILE } from './runEnv.ts';

export type Account = { email: string; loginPassword: string; masterPassword: string };

function readJson<T>(file: string, fallback: T): T {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : fallback;
}

function writeJson(file: string, value: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2));
}

export function rememberSecret<T extends string>(value: T, file = SECRETS_FILE): T {
  const secrets = readJson<string[]>(file, []);
  if (!secrets.includes(value)) writeJson(file, [...secrets, value]);
  return value;
}

export const rememberedSecrets = (file = SECRETS_FILE) => readJson<string[]>(file, []);

export function rememberAccount(account: Account, file = ACCOUNTS_FILE, secretsFile = SECRETS_FILE) {
  writeJson(file, [...readJson<Account[]>(file, []).filter((a) => a.email !== account.email), account]);
  rememberSecret(account.loginPassword, secretsFile);
  rememberSecret(account.masterPassword, secretsFile);
}

export const rememberedAccounts = (file = ACCOUNTS_FILE) => readJson<Account[]>(file, []);

export const unique = (prefix: string) => `${prefix}-${randomBytes(6).toString('hex')}`;

export function newAccount(name: string): Account {
  const tag = randomBytes(4).toString('hex');
  return {
    email: `${name}.${tag}@e2e.family-vault.test`,
    loginPassword: `Login ${tag} correct horse battery staple!`,
    masterPassword: `Master ${tag} tidal ember gravel forty orchid`,
  };
}

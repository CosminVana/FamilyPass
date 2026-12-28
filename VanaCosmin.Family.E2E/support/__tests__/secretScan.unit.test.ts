import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { newAccount, rememberAccount, rememberedAccounts, rememberedSecrets, rememberSecret, unique } from '../runState.ts';
import { findInText, parseHits } from '../secretScan.ts';

describe('parseHits', () => {
  it('reads one JSON object per line and ignores anything else', () => {
    const output = 'WARNING: something\r\n{"table":"dbo.Items","column":"Notes","needle":2,"rows":1}\r\n\r\n';

    assert.deepEqual(parseHits(output), [{ table: 'dbo.Items', column: 'Notes', needle: 2, rows: 1 }]);
    assert.deepEqual(parseHits(''), []);
  });
});

describe('findInText', () => {
  it('returns the indexes of the needles found', () => {
    assert.deepEqual(findInText('a log line with secret-1 inside', ['secret-0', 'secret-1', '']), [1]);
  });
});

describe('run state', () => {
  it('keeps secrets once and accounts by email', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'e2e-state-'));
    const secrets = path.join(directory, 'secrets.json');
    const accounts = path.join(directory, 'accounts.json');

    rememberSecret('one', secrets);
    rememberSecret('one', secrets);
    rememberSecret('two', secrets);
    assert.deepEqual(rememberedSecrets(secrets), ['one', 'two']);

    const ana = newAccount('ana');
    rememberAccount(ana, accounts, secrets);
    rememberAccount({ ...ana, loginPassword: 'changed' }, accounts, secrets);
    assert.ok(rememberedSecrets(secrets).includes(ana.masterPassword));
    assert.deepEqual(rememberedAccounts(accounts), [{ ...ana, loginPassword: 'changed' }]);
  });

  it('makes distinct values and accounts', () => {
    assert.notEqual(unique('title'), unique('title'));
    const a = newAccount('ana');
    const b = newAccount('ana');
    assert.notEqual(a.email, b.email);
    assert.notEqual(a.masterPassword, a.loginPassword);
  });
});

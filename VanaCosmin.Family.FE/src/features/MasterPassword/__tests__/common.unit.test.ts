import { describe, expect, it } from 'vitest';

import { canChangeMasterPassword, changeFailure, masterPasswordChecks } from '../common';

const CURRENT = 'harbor-maple-quartz-seventy';
const NEXT = 'lantern orbit velvet ninety';

const valid = { current: CURRENT, next: NEXT, confirm: NEXT, score: 4 };

describe('masterPasswordChecks', () => {
  it('passes a long, strong, different and confirmed password', () => {
    expect(masterPasswordChecks(valid)).toEqual({
      longEnough: true,
      strongEnough: true,
      differsFromCurrent: true,
      differsFromLogin: true,
      matches: true,
    });
  });

  it('needs a strength score of at least 3', () => {
    expect(masterPasswordChecks({ ...valid, score: 2 }).strongEnough).toBe(false);
    expect(masterPasswordChecks({ ...valid, score: undefined }).strongEnough).toBe(false);
    expect(masterPasswordChecks({ ...valid, score: 3 }).strongEnough).toBe(true);
  });

  it('refuses the current master password, also in another Unicode form', () => {
    expect(
      masterPasswordChecks({ ...valid, next: CURRENT, confirm: CURRENT }).differsFromCurrent,
    ).toBe(false);
    const composed = 'café-harbor-maple-quartz';
    const decomposed = 'cafe\u0301-harbor-maple-quartz';
    expect(
      masterPasswordChecks({ ...valid, current: composed, next: decomposed, confirm: decomposed })
        .differsFromCurrent,
    ).toBe(false);
  });

  it('refuses the login password and its spellings only when it was entered', () => {
    expect(masterPasswordChecks({ ...valid, loginPassword: NEXT }).differsFromLogin).toBe(false);
    expect(
      masterPasswordChecks({ ...valid, loginPassword: 'Lantern Orbit Velvet Ninety' })
        .differsFromLogin,
    ).toBe(false);
    expect(masterPasswordChecks({ ...valid, loginPassword: '' }).differsFromLogin).toBe(true);
    expect(
      masterPasswordChecks({ ...valid, loginPassword: 'a long and unique login passphrase' })
        .differsFromLogin,
    ).toBe(true);
  });

  it('needs a matching confirmation and enough length', () => {
    expect(masterPasswordChecks({ ...valid, confirm: `${NEXT}!` }).matches).toBe(false);
    expect(masterPasswordChecks({ ...valid, next: 'short', confirm: 'short' }).longEnough).toBe(
      false,
    );
  });
});

describe('canChangeMasterPassword', () => {
  it('needs every check, the current password and the acknowledgement', () => {
    expect(canChangeMasterPassword(valid, true)).toBe(true);
    expect(canChangeMasterPassword(valid, false)).toBe(false);
    expect(canChangeMasterPassword({ ...valid, current: '' }, true)).toBe(false);
    expect(canChangeMasterPassword({ ...valid, confirm: '' }, true)).toBe(false);
  });
});

describe('changeFailure', () => {
  it('maps 409 to a conflict and anything else to a failure', () => {
    expect(changeFailure({ status: 409, data: {} })).toEqual({ status: 'conflict' });
    expect(changeFailure({ status: 403, data: {} })).toEqual({ status: 'failed' });
    expect(changeFailure(new Error('offline'))).toEqual({ status: 'failed' });
  });
});

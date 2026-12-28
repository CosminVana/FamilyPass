import { afterEach, describe, expect, it } from 'vitest';

import {
  isStepUpFresh,
  isStepUpPending,
  requestStepUp,
  requireStepUp,
  setAccessToken,
  settleStepUp,
  STEP_UP_VALIDITY_MS,
  stepUpAt,
  subscribeStepUp,
} from '~/store';
import { mockStepUpToken } from '~/test/__mocks__/authUserMock';

afterEach(() => {
  settleStepUp(false);
  setAccessToken(null);
});

describe('stepUpAt', () => {
  it('reads the step_up_at claim of the token in milliseconds', () => {
    expect(stepUpAt(mockStepUpToken(1_700_000_000_000))).toBe(1_700_000_000_000);
  });

  it.each([
    ['no token', null],
    ['a token without a payload', 'header'],
    ['a payload that is not base64', 'a.%%%.c'],
    ['a payload that is not JSON', `a.${btoa('plain text')}.c`],
    ['a token without the claim', `a.${btoa('{"sub":"1"}')}.c`],
    ['a claim that is not a number', `a.${btoa('{"step_up_at":"yesterday"}')}.c`],
  ])('is null for %s', (_, token) => {
    expect(stepUpAt(token)).toBeNull();
  });
});

describe('isStepUpFresh', () => {
  it('is false without a token or a claim', () => {
    expect(isStepUpFresh()).toBe(false);
    setAccessToken('jwtHeader.payload.signature');
    expect(isStepUpFresh()).toBe(false);
  });

  it('is true for a recent claim and false once the validity has passed', () => {
    const now = Date.now();
    setAccessToken(mockStepUpToken(now - 60_000));

    expect(isStepUpFresh(now)).toBe(true);
    expect(isStepUpFresh(now - 60_000 + STEP_UP_VALIDITY_MS + 1)).toBe(false);
  });

  it('stops trusting a claim a few seconds before the API would', () => {
    const now = Date.now();
    setAccessToken(mockStepUpToken(now - STEP_UP_VALIDITY_MS + 5_000));

    expect(isStepUpFresh(now)).toBe(false);
  });
});

describe('requestStepUp', () => {
  it('is single flight: concurrent callers share one request and its outcome', async () => {
    const first = requestStepUp();
    const second = requestStepUp();

    expect(first).toBe(second);
    expect(isStepUpPending()).toBe(true);

    settleStepUp(true);

    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(isStepUpPending()).toBe(false);
  });

  it('tells subscribers when it opens and closes', () => {
    let calls = 0;
    const unsubscribe = subscribeStepUp(() => (calls += 1));

    void requestStepUp();
    settleStepUp(false);
    unsubscribe();
    void requestStepUp();

    expect(calls).toBe(2);
  });

  it('can be asked again after it was cancelled', async () => {
    const cancelled = requestStepUp();
    settleStepUp(false);
    await expect(cancelled).resolves.toBe(false);

    const again = requestStepUp();
    settleStepUp(true);

    await expect(again).resolves.toBe(true);
  });
});

describe('requireStepUp', () => {
  it('resolves at once without a prompt while the claim is fresh', async () => {
    setAccessToken(mockStepUpToken());

    await expect(requireStepUp()).resolves.toBe(true);
    expect(isStepUpPending()).toBe(false);
  });

  it('asks when there is no fresh claim and returns the answer', async () => {
    const answer = requireStepUp();
    await Promise.resolve();

    expect(isStepUpPending()).toBe(true);
    settleStepUp(false);
    await expect(answer).resolves.toBe(false);
  });
});

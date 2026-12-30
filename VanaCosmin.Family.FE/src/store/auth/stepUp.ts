import { getAccessToken } from './tokenStore';

export const STEP_UP_ERROR_KEY = 'StepUpRequired';

export const STEP_UP_VALIDITY_MS = 5 * 60 * 1000;

const FRESHNESS_MARGIN_MS = 10 * 1000;

const CLAIM = 'step_up_at';

export const stepUpAt = (token: string | null): number | null => {
  const payload = token?.split('.')[1];
  if (!payload) return null;

  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    const seconds =
      claims && typeof claims === 'object' && CLAIM in claims ? Number(claims[CLAIM]) : Number.NaN;
    return Number.isFinite(seconds) ? seconds * 1000 : null;
  } catch {
    return null;
  }
};

export const isStepUpFresh = (now: number = Date.now()): boolean => {
  const at = stepUpAt(getAccessToken());
  return at !== null && now - at < STEP_UP_VALIDITY_MS - FRESHNESS_MARGIN_MS;
};

type Pending = { promise: Promise<boolean>; settle: (confirmed: boolean) => void };

let pending: Pending | null = null;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export const requestStepUp = (): Promise<boolean> => {
  if (!pending) {
    let settle!: (confirmed: boolean) => void;
    const promise = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    pending = { promise, settle };
    notify();
  }

  return pending.promise;
};

export const requireStepUp = async (): Promise<boolean> =>
  isStepUpFresh() ? true : await requestStepUp();

export const settleStepUp = (confirmed: boolean): void => {
  const current = pending;
  pending = null;
  current?.settle(confirmed);
  notify();
};

export const isStepUpPending = (): boolean => pending !== null;

export const subscribeStepUp = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

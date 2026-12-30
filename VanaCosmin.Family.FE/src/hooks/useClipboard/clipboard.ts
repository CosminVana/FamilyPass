import { keyRing, textMatcher } from '~/crypto';

interface Copy {
  isIn: (text: string) => boolean;
  clearAt: number;
  timer?: ReturnType<typeof setTimeout>;
}

let pending: Copy | undefined;
let leftBehind = false;
let watching = false;
const listeners = new Set<() => void>();

const withoutCarriageReturns = (text: string) => text.replace(/\r\n?/g, '\n');

function setLeftBehind(value: boolean) {
  leftBehind = value;
  listeners.forEach((listener) => listener());
}

export const isCopyLeftBehind = (): boolean => leftBehind;

export const subscribeLeftBehind = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const dismissLeftBehind = (): void => setLeftBehind(false);

export function cancelClipboardClear() {
  clearTimeout(pending?.timer);
  pending = undefined;
}

async function clearIfDue() {
  if (!pending || Date.now() < pending.clearAt || !document.hasFocus()) return;
  const copy = pending;
  cancelClipboardClear();

  try {
    const text = withoutCarriageReturns(await navigator.clipboard.readText());
    if (!pending && copy.isIn(text)) await navigator.clipboard.writeText('');
  } catch {
    if (pending) return;
    if (document.hasFocus()) setLeftBehind(true);
    else pending = copy;
  }
}

function clearNow() {
  if (pending) pending.clearAt = 0;
  void clearIfDue();
}

function watchPage() {
  if (watching) return;
  watching = true;
  keyRing.onLocked(clearNow);
  window.addEventListener('focus', () => void clearIfDue());
}

export async function copySecret(value: string, clearAfterSeconds: number): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    return false;
  }

  cancelClipboardClear();
  setLeftBehind(false);
  const delay = clearAfterSeconds * 1000;
  pending = {
    isIn: textMatcher(withoutCarriageReturns(value)),
    clearAt: Date.now() + delay,
    timer: setTimeout(() => void clearIfDue(), delay),
  };
  watchPage();
  return true;
}

export async function clearLeftBehind(): Promise<void> {
  try {
    await navigator.clipboard.writeText('');
    setLeftBehind(false);
  } catch {}
}

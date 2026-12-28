import { keyRing } from '~/crypto';

let pending: { value: string; timer: ReturnType<typeof setTimeout> } | undefined;
let watchingLock = false;

export function cancelClipboardClear() {
  if (pending) clearTimeout(pending.timer);
  pending = undefined;
}

async function clearIfUnchanged() {
  const current = pending;
  cancelClipboardClear();
  if (!current || !document.hasFocus()) return;

  try {
    if ((await navigator.clipboard.readText()) === current.value) {
      await navigator.clipboard.writeText('');
    }
  } catch {}
}

export async function copySecret(value: string, clearAfterSeconds: number): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    return false;
  }

  cancelClipboardClear();
  pending = { value, timer: setTimeout(() => void clearIfUnchanged(), clearAfterSeconds * 1000) };

  if (!watchingLock) {
    watchingLock = true;
    keyRing.onLocked(() => void clearIfUnchanged());
  }
  return true;
}

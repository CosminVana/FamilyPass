import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { unlockTestKeyRing } from '~/test/crypto';

import { cancelClipboardClear, copySecret } from '../clipboard';

let clipboardText: string;
const writeText = vi.fn((text: string) => {
  clipboardText = text;
  return Promise.resolve();
});
const readText = vi.fn(() => Promise.resolve(clipboardText));

beforeEach(async () => {
  vi.useFakeTimers();
  clipboardText = '';
  writeText.mockClear();
  readText.mockClear();
  vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({
    writeText,
    readText,
  } as unknown as Clipboard);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  await unlockTestKeyRing();
});

afterEach(() => {
  cancelClipboardClear();
  keyRing.lock();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('copySecret', () => {
  it('copies and clears the clipboard after the delay while it still holds the value', async () => {
    expect(await copySecret('s3cret', 30)).toBe(true);
    expect(clipboardText).toBe('s3cret');

    await vi.advanceTimersByTimeAsync(29_000);
    expect(clipboardText).toBe('s3cret');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(clipboardText).toBe('');
  });

  it('leaves the clipboard alone when the user copied something else meanwhile', async () => {
    await copySecret('s3cret', 30);
    clipboardText = 'something else';

    await vi.advanceTimersByTimeAsync(30_000);

    expect(clipboardText).toBe('something else');
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it('does not clear while the page has no focus, nor when the clipboard cannot be read', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    await copySecret('first', 5);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(clipboardText).toBe('first');

    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    readText.mockRejectedValueOnce(new Error('denied'));
    await copySecret('second', 5);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(clipboardText).toBe('second');
  });

  it('restarts the countdown on a newer copy', async () => {
    await copySecret('one', 10);
    await vi.advanceTimersByTimeAsync(8_000);
    await copySecret('two', 10);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(clipboardText).toBe('two');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(clipboardText).toBe('');
  });

  it('clears at once when the vault locks', async () => {
    await copySecret('s3cret', 300);

    keyRing.lock();
    await vi.advanceTimersByTimeAsync(0);

    expect(clipboardText).toBe('');
  });

  it('reports a refused copy', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    expect(await copySecret('s3cret', 30)).toBe(false);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { unlockTestKeyRing } from '~/test/crypto';

import {
  cancelClipboardClear,
  clearLeftBehind,
  copySecret,
  dismissLeftBehind,
  isCopyLeftBehind,
} from '../clipboard';

let clipboardText: string;
let focused: boolean;
const page = new EventTarget();
const writeText = vi.fn((text: string) => {
  clipboardText = text;
  return Promise.resolve();
});
const readText = vi.fn(() => Promise.resolve(clipboardText));

const leavePage = () => {
  focused = false;
};
const comeBack = async () => {
  focused = true;
  page.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(async () => {
  vi.useFakeTimers();
  clipboardText = '';
  focused = true;
  writeText.mockClear();
  readText.mockClear();
  vi.stubGlobal('navigator', { clipboard: { writeText, readText } });
  vi.stubGlobal('document', { hasFocus: () => focused });
  vi.stubGlobal('window', page);
  await unlockTestKeyRing();
});

afterEach(() => {
  cancelClipboardClear();
  dismissLeftBehind();
  keyRing.lock();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('copySecret', () => {
  it('copies and clears the clipboard after the delay while it still holds the value', async () => {
    expect(await copySecret('s3cret', 30)).toBe(true);
    expect(clipboardText).toBe('s3cret');

    await vi.advanceTimersByTimeAsync(29_000);
    expect(clipboardText).toBe('s3cret');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(clipboardText).toBe('');
    expect(isCopyLeftBehind()).toBe(false);
  });

  it('clears as soon as the user comes back when the time was up in another window', async () => {
    await copySecret('s3cret', 30);
    leavePage();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(clipboardText).toBe('s3cret');

    await comeBack();

    expect(clipboardText).toBe('');
  });

  it('waits for the rest of the delay when the user comes back early', async () => {
    await copySecret('s3cret', 30);
    leavePage();
    await vi.advanceTimersByTimeAsync(10_000);

    await comeBack();
    expect(clipboardText).toBe('s3cret');

    await vi.advanceTimersByTimeAsync(20_000);
    expect(clipboardText).toBe('');
  });

  it('clears on return even when the browser had stopped the timer', async () => {
    await copySecret('s3cret', 30);
    leavePage();
    vi.setSystemTime(Date.now() + 60_000);

    await comeBack();

    expect(clipboardText).toBe('');
  });

  it('leaves the clipboard alone when the user copied something else meanwhile', async () => {
    await copySecret('s3cret', 30);
    leavePage();
    clipboardText = 'something else';
    await vi.advanceTimersByTimeAsync(30_000);

    await comeBack();
    await comeBack();

    expect(clipboardText).toBe('something else');
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(readText).toHaveBeenCalledTimes(1);
    expect(isCopyLeftBehind()).toBe(false);
  });

  it('recognizes a value with several lines after the system changed the line ends', async () => {
    await copySecret('one\ntwo', 30);
    clipboardText = 'one\r\ntwo';

    await vi.advanceTimersByTimeAsync(30_000);

    expect(clipboardText).toBe('');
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

  it('keeps a newer copy that was made while the browser was asking for permission to read', async () => {
    let allow!: (text: string) => void;
    readText.mockReturnValueOnce(new Promise((resolve) => (allow = resolve)));
    await copySecret('one', 10);
    await vi.advanceTimersByTimeAsync(10_000);

    await copySecret('two', 10);
    allow('one');
    await vi.advanceTimersByTimeAsync(0);

    expect(clipboardText).toBe('two');
  });

  it('clears at once when the vault locks', async () => {
    await copySecret('s3cret', 300);

    keyRing.lock();
    await vi.advanceTimersByTimeAsync(0);

    expect(clipboardText).toBe('');
  });

  it('clears on return when the vault locked while the user was away', async () => {
    await copySecret('s3cret', 300);
    leavePage();
    keyRing.lock();
    await vi.advanceTimersByTimeAsync(0);
    expect(clipboardText).toBe('s3cret');

    await comeBack();

    expect(clipboardText).toBe('');
  });

  it('reports a refused copy', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    expect(await copySecret('s3cret', 30)).toBe(false);
  });
});

describe('a clipboard the browser does not let the app read', () => {
  it('is reported, and cleared when the user asks for it', async () => {
    readText.mockRejectedValueOnce(new Error('denied'));
    await copySecret('s3cret', 30);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(clipboardText).toBe('s3cret');
    expect(isCopyLeftBehind()).toBe(true);

    await clearLeftBehind();

    expect(clipboardText).toBe('');
    expect(isCopyLeftBehind()).toBe(false);
  });

  it('stays reported when clearing fails, and is forgotten on a newer copy', async () => {
    readText.mockRejectedValueOnce(new Error('denied'));
    await copySecret('s3cret', 30);
    await vi.advanceTimersByTimeAsync(30_000);

    writeText.mockRejectedValueOnce(new Error('denied'));
    await clearLeftBehind();
    expect(isCopyLeftBehind()).toBe(true);

    await copySecret('newer', 30);
    expect(isCopyLeftBehind()).toBe(false);
  });

  it('is tried again when the user left while it was being read', async () => {
    readText.mockImplementationOnce(() => {
      leavePage();
      return Promise.reject(new Error('Document is not focused.'));
    });
    await copySecret('s3cret', 30);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isCopyLeftBehind()).toBe(false);

    await comeBack();

    expect(clipboardText).toBe('');
  });
});

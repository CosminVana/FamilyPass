import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { unlockTestKeyRing } from '~/test/crypto';

import { lockAllTabs } from '../otherTabs';

let otherTab: BroadcastChannel;
const heard = vi.fn<(message: unknown) => void>();

beforeEach(async () => {
  heard.mockClear();
  otherTab = new BroadcastChannel('family-vault-tabs');
  otherTab.onmessage = ({ data }: MessageEvent<unknown>) => heard(data);
  await unlockTestKeyRing();
});

afterEach(() => otherTab.close());

it('locks this tab and asks the others to lock', async () => {
  lockAllTabs();

  expect(keyRing.isUnlocked()).toBe(false);
  await vi.waitFor(() => expect(heard).toHaveBeenCalledWith('locked'));
});

it('keeps the lock of an idle tab to itself, so it does not lock the tab in use', async () => {
  keyRing.lock();
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(heard).not.toHaveBeenCalled();
});

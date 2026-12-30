import { keyRing } from '~/crypto';

type TabMessage = 'locked' | 'signedOut';

const CHANNEL_NAME = 'family-vault-tabs';

let channel: BroadcastChannel | undefined;

const openChannel = () => (channel ??= new BroadcastChannel(CHANNEL_NAME));

export const tellOtherTabs = (message: TabMessage): void => openChannel().postMessage(message);

export const listenToOtherTabs = (handlers: Record<TabMessage, () => void>): void =>
  openChannel().addEventListener('message', ({ data }: MessageEvent<unknown>) => {
    if (data === 'locked' || data === 'signedOut') handlers[data]();
  });

export const lockAllTabs = (): void => {
  keyRing.lock();
  tellOtherTabs('locked');
};

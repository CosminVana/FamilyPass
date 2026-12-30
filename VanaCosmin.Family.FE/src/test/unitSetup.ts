import '~/security/zodConfig';
import '~/localization';

import { afterEach, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { forgetLink } from '~/security/linkValues';
import { wipeSessionSecrets } from '~/security/sessionSecrets';

import { MOCK_BASE_URL } from './__mocks__/constants';

vi.mock('~/config', () => ({
  API_PATH: MOCK_BASE_URL,
  OPERATOR_NAME: 'Test operator',
  OPERATOR_CONTACT: 'operator@example.com',
}));

afterEach(() => {
  if (keyRing.isUnlocked()) keyRing.lock();
  wipeSessionSecrets();
  forgetLink();
});

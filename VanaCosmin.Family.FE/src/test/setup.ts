import '~/security/zodConfig';
import '~/localization';

import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';

import { forgetLink } from '~/security/linkValues';
import { wipeSessionSecrets } from '~/security/sessionSecrets';

import { MOCK_BASE_URL } from './__mocks__/constants';
import { resetMockServerAccount } from './handlers/account';
import { resetMockFamilies } from './handlers/families';
import { resetMockFolders } from './handlers/folders';
import { resetMockItems } from './handlers/items';
import { resetMockPeople } from './handlers/users';
import { resetMockVaults } from './handlers/vaults';
import { server } from './server';

vi.mock('~/config', () => ({
  API_PATH: MOCK_BASE_URL,
  OPERATOR_NAME: 'Test operator',
  OPERATOR_CONTACT: 'operator@example.com',
}));

configure({ asyncUtilTimeout: 5000 });

beforeAll(async () => {
  await server.start();
});
afterEach(() => {
  server.resetHandlers();
  resetMockServerAccount();
  resetMockItems();
  resetMockFolders();
  resetMockPeople();
  resetMockVaults();
  resetMockFamilies();
  wipeSessionSecrets();
  forgetLink();
  localStorage.clear();
  cleanup();
});
afterAll(() => {
  server.stop();
});

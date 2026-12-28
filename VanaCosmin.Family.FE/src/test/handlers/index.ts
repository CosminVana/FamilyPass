import { accountHandlers } from './account';
import { authHandlers } from './auth';
import { familyHandlers } from './families';
import { folderHandlers } from './folders';
import { itemHandlers } from './items';
import { userHandlers } from './users';
import { vaultHandlers } from './vaults';

export const handlers = [
  ...authHandlers,
  ...accountHandlers,
  ...itemHandlers,
  ...folderHandlers,
  ...userHandlers,
  ...vaultHandlers,
  ...familyHandlers,
];

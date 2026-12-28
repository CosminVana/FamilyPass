import { CONNECTION_STRING, DATABASE } from './runEnv.ts';
import { dropDatabase } from './secretScan.ts';

export default function globalTeardown() {
  if (process.env.E2E_KEEP_DB) {
    console.log(`E2E: kept database ${DATABASE}`);
    return;
  }
  try {
    dropDatabase(CONNECTION_STRING, DATABASE);
  } catch (error) {
    console.warn(`E2E: couldn't drop ${DATABASE}: ${String(error)}`);
  }
}

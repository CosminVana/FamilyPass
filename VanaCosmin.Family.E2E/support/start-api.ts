import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';

import { API_LOG, apiEnvironment, CONNECTION_STRING, EMAIL_DIR, REPO_ROOT, RUN_DIR } from './runEnv.ts';

mkdirSync(EMAIL_DIR, { recursive: true });
mkdirSync(RUN_DIR, { recursive: true });
const solution = path.join(REPO_ROOT, 'VanaCosmin.Family');
const env = { ...process.env, ...apiEnvironment() };

const migrate = spawnSync(
  'dotnet',
  [
    'ef', 'database', 'update',
    '-p', 'VanaCosmin.Family.Persistence',
    '-s', 'VanaCosmin.Family.Api',
    '--connection', CONNECTION_STRING,
  ],
  { cwd: solution, env, stdio: 'inherit', shell: process.platform === 'win32' },
);
if (migrate.status !== 0) {
  console.error('E2E: creating the database failed (is the SQL Server in E2E_SQL_SERVER running, and dotnet-ef installed?).');
  process.exit(migrate.status ?? 1);
}

const log = createWriteStream(API_LOG, { flags: 'a' });
const api = spawn(
  'dotnet',
  ['run', '--project', 'VanaCosmin.Family.Api', '--no-launch-profile'],
  { cwd: solution, env, shell: process.platform === 'win32' },
);
api.stdout.on('data', (chunk: Buffer) => {
  log.write(chunk);
  process.stdout.write(chunk);
});
api.stderr.on('data', (chunk: Buffer) => {
  log.write(chunk);
  process.stderr.write(chunk);
});
api.on('exit', (code) => {
  log.end();
  process.exit(code ?? 0);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => api.kill(signal));

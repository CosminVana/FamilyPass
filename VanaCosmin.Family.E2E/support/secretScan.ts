import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { E2E_ROOT } from './runEnv.ts';

export type DatabaseHit = { table: string; column: string; needle: number; rows: number };

const powershell = process.platform === 'win32' ? 'powershell' : 'pwsh';
const script = path.join(E2E_ROOT, 'support', 'database.ps1');

function runDatabaseScript(args: string[]) {
  const result = spawnSync(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], {
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`database.ps1 failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}

export function scanDatabase(connectionString: string, needles: string[], workDir: string): DatabaseHit[] {
  const needlesFile = path.join(workDir, 'needles.txt');
  writeFileSync(needlesFile, needles.join('\n'), 'utf8');
  try {
    return parseHits(runDatabaseScript(['-Action', 'Scan', '-ConnectionString', connectionString, '-NeedlesFile', needlesFile]));
  } finally {
    writeFileSync(needlesFile, '');
  }
}

export function dropDatabase(connectionString: string, database: string) {
  runDatabaseScript(['-Action', 'Drop', '-ConnectionString', connectionString, '-Database', database]);
}

export function parseHits(output: string): DatabaseHit[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as DatabaseHit);
}

export function findInText(text: string, needles: string[]): number[] {
  return needles.flatMap((needle, index) => (needle && text.includes(needle) ? [index] : []));
}

export const readIfExists = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

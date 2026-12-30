import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(import.meta.dirname, '..', 'dist');
const assets = path.join(dist, 'assets');
const failures = [];
const fail = (message) => failures.push(message);

if (!fs.existsSync(assets)) {
  console.error('check-build: dist/assets not found, run vite build first.');
  process.exit(1);
}

const files = fs.readdirSync(assets);
const workers = files.filter((name) => /^kdf\.worker-[\w-]+\.js$/.test(name));
if (workers.length !== 1) {
  fail(`expected exactly one kdf.worker chunk in dist/assets, found ${workers.length}`);
} else {
  const worker = fs.readFileSync(path.join(assets, workers[0]), 'utf8');
  if (!worker.includes('crypto_pwhash'))
    fail(`${workers[0]} doesn't contain libsodium's crypto_pwhash`);
  if (/\bimportScripts\s*\(\s*["'`]https?:/.test(worker))
    fail(`${workers[0]} imports a remote script`);
}

const scripts = files.filter((name) => name.endsWith('.js'));
let workerReferences = 0;
for (const name of scripts) {
  const code = fs.readFileSync(path.join(assets, name), 'utf8');
  for (const match of code.matchAll(/["'`]([^"'`]*kdf\.worker-[\w-]+\.js)["'`]/g)) {
    workerReferences++;
    if (
      !match[1].startsWith('/assets/') &&
      !match[1].startsWith('assets/') &&
      !match[1].startsWith('./')
    ) {
      fail(`${name} references the KDF worker by a non same-origin URL: ${match[1]}`);
    }
  }
  if (/new\s+Worker\s*\(\s*["'`](?:blob|data):/.test(code))
    fail(`${name} starts a blob:/data: worker`);
}

if (workers.length === 1 && workerReferences === 0)
  fail(`no script references ${workers[0]}: the app can't start the Argon2id worker`);

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!/\bsrc=/.test(attributes) || body.trim()) fail('index.html contains an inline script');
}
if (/(?:src|href)=["']https?:\/\//.test(html)) fail('index.html loads a third-party URL');

const licensesFile = path.join(dist, 'licenses.html');
const licenses = fs.existsSync(licensesFile) ? fs.readFileSync(licensesFile, 'utf8') : '';
for (const credit of [
  'Electronic Frontier Foundation',
  'OpenSubtitles',
  '@fontsource/roboto',
  'libsodium',
  '@mui/material',
]) {
  if (!licenses.includes(credit)) fail(`licenses.html doesn't credit ${credit}`);
}

const css = files.filter((name) => name.endsWith('.css'));
for (const name of [...css, ...scripts]) {
  const code = fs.readFileSync(path.join(assets, name), 'utf8');
  if (/url\(\s*["']?data:/.test(code)) fail(`${name} inlines an asset as a data: URI`);
}

const REMOTE = String.raw`(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}`;
const remoteLoads = [
  [new RegExp(String.raw`\bimport\s*\(\s*["'\`]` + REMOTE, 'i'), 'imports a module from another origin'],
  [new RegExp(String.raw`\bimportScripts\s*\(\s*["'\`]` + REMOTE, 'i'), 'imports a script from another origin'],
  [new RegExp(String.raw`\bnew\s+(?:Shared)?Worker\s*\(\s*["'\`]` + REMOTE, 'i'), 'starts a worker from another origin'],
  [new RegExp(String.raw`\bfetch\s*\(\s*["'\`]` + REMOTE, 'i'), 'fetches from another origin'],
  [new RegExp(String.raw`\bfrom\s*["'\`]` + REMOTE, 'i'), 'imports a module from another origin'],
];
for (const name of scripts) {
  const code = fs.readFileSync(path.join(assets, name), 'utf8');
  for (const [pattern, problem] of remoteLoads) if (pattern.test(code)) fail(`${name} ${problem}`);
}
for (const name of css) {
  const code = fs.readFileSync(path.join(assets, name), 'utf8');
  if (new RegExp(String.raw`(?:@import\s+|url\(\s*)["']?` + REMOTE, 'i').test(code))
    fail(`${name} loads a stylesheet or font from another origin`);
}

if (failures.length) {
  console.error(`check-build failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `check-build: OK (worker ${workers[0]}, ${scripts.length} scripts, no inline scripts, no third-party loads)`,
);

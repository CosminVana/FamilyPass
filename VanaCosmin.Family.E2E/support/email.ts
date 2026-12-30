import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type Email = { file: string; to: string; subject: string; text: string; writtenAt: number };

function unfold(headerBlock: string) {
  const headers = new Map<string, string>();
  for (const line of headerBlock.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon > 0) headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
  }
  return headers;
}

function split(raw: string) {
  const end = raw.search(/\r?\n\r?\n/);
  if (end < 0) return { headers: unfold(raw), body: '' };
  return { headers: unfold(raw.slice(0, end)), body: raw.slice(end).replace(/^\r?\n\r?\n/, '') };
}

function decodeQuotedPrintable(body: string) {
  const bytes: number[] = [];
  const text = body.replace(/=\r?\n/g, '');
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '=' && /^[0-9A-F]{2}$/i.test(text.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...Buffer.from(text[i], 'utf8'));
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function decodeBody(body: string, encoding: string | undefined) {
  switch (encoding?.toLowerCase()) {
    case 'base64':
      return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
    case 'quoted-printable':
      return decodeQuotedPrintable(body);
    default:
      return body;
  }
}

export function decodeHeader(value: string) {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_match, _charset: string, kind: string, data: string) =>
      kind.toUpperCase() === 'B'
        ? Buffer.from(data, 'base64').toString('utf8')
        : decodeQuotedPrintable(data.replace(/_/g, ' ')),
    );
}

export function parseEml(raw: string): Omit<Email, 'file' | 'writtenAt'> {
  const { headers, body } = split(raw);
  const contentType = headers.get('content-type') ?? 'text/plain';
  let text: string;
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (boundary) {
    const parts = body.split(`--${boundary}`).slice(1).filter((part) => !part.startsWith('--'));
    const parsed = parts.map((part) => split(part.replace(/^\r?\n/, '')));
    const plain = parsed.find((part) => (part.headers.get('content-type') ?? '').startsWith('text/plain')) ?? parsed[0];
    text = plain ? decodeBody(plain.body, plain.headers.get('content-transfer-encoding')) : '';
  } else {
    text = decodeBody(body, headers.get('content-transfer-encoding'));
  }
  return { to: headers.get('to') ?? '', subject: decodeHeader(headers.get('subject') ?? ''), text: text.trim() };
}

export function readEmails(directory: string): Email[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith('.eml'))
    .map((name) => {
      const file = path.join(directory, name);
      return { file, writtenAt: statSync(file).mtimeMs, ...parseEml(readFileSync(file, 'utf8')) };
    })
    .sort((a, b) => a.writtenAt - b.writtenAt);
}

export function findLink(text: string, pathPrefix: string): string | undefined {
  for (const match of text.matchAll(/https?:\/\/[^\s<>"')]+/g)) {
    const url = new URL(match[0]);
    if (url.pathname.startsWith(pathPrefix)) return url.toString();
  }
  return undefined;
}

export async function waitForEmail(
  directory: string,
  to: string,
  subject: string,
  { timeoutMs = 30_000, after = 0 }: { timeoutMs?: number; after?: number } = {},
): Promise<Email> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const match = readEmails(directory)
      .filter((email) => email.writtenAt >= after)
      .filter((email) => email.to.toLowerCase().includes(to.toLowerCase()) && email.subject.includes(subject))
      .at(-1);
    if (match) return match;
    if (Date.now() > deadline) throw new Error(`No email "${subject}" to ${to} within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { decodeHeader, findLink, parseEml, readEmails, waitForEmail } from '../email.ts';

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64').replace(/.{68}/g, '$&\r\n');

const eml = (to: string, subject: string, text: string) =>
  [
    'X-Sender: "Family Vault" <no-reply@family-vault.e2e>',
    `X-Receiver: ${to}`,
    'MIME-Version: 1.0',
    'From: "Family Vault" <no-reply@family-vault.e2e>',
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: multipart/alternative;',
    ' boundary=--boundary_0_abc',
    '',
    '',
    '----boundary_0_abc',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(text),
    '----boundary_0_abc',
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(`<p>${text}</p>`),
    '----boundary_0_abc--',
    '',
  ].join('\r\n');

describe('parseEml', () => {
  it('reads the plain-text part, the recipient and the subject', () => {
    const text = 'Confirm your address: http://localhost:5174/confirm-email#userId=1&token=a%2Bb\r\n\r\n— Family Vault';
    const email = parseEml(eml('ana@e2e.test', 'Family Vault: Confirm your email', text));

    assert.equal(email.to, 'ana@e2e.test');
    assert.equal(email.subject, 'Family Vault: Confirm your email');
    assert.equal(email.text, text);
  });

  it('decodes quoted-printable bodies and encoded-word subjects', () => {
    const raw = ['To: bob@e2e.test', 'Subject: =?utf-8?B?SGVsbG8g4oCU?=', 'Content-Transfer-Encoding: quoted-printable', '', 'Caf=C3=A9 =', 'link'].join('\r\n');

    const email = parseEml(raw);

    assert.equal(email.subject, 'Hello —');
    assert.equal(email.text, 'Café link');
  });

  it('decodes Q-encoded words', () => {
    assert.equal(decodeHeader('=?utf-8?Q?Caf=C3=A9_au_lait?='), 'Café au lait');
  });
});

describe('findLink', () => {
  it('finds the link with the given path, keeping its values', () => {
    const text = 'See https://example.com/help or open http://localhost:5174/families/invitations#token=abc123.';

    assert.equal(findLink(text, '/families/invitations'), 'http://localhost:5174/families/invitations#token=abc123.');
    assert.equal(findLink(text, '/confirm-email'), undefined);
  });
});

describe('readEmails and waitForEmail', () => {
  it('finds the newest matching email in the pickup directory', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'e2e-emails-'));
    writeFileSync(path.join(directory, 'a.eml'), eml('ana@e2e.test', 'Family Vault: Confirm your email', 'first'));
    writeFileSync(path.join(directory, 'b.eml'), eml('bob@e2e.test', 'Family Vault: Confirm your email', 'other'));

    assert.equal(readEmails(directory).length, 2);
    const email = await waitForEmail(directory, 'ANA@e2e.test', 'Confirm your email', { timeoutMs: 1000 });
    assert.equal(email.text, 'first');
    await assert.rejects(waitForEmail(directory, 'cleo@e2e.test', 'Confirm', { timeoutMs: 300 }));
  });
});

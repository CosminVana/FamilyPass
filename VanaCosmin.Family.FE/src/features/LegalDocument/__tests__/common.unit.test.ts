import { describe, expect, it } from 'vitest';

import privacy from '~/locales/en/privacy.json';
import terms from '~/locales/en/terms.json';
import translation from '~/locales/en/translation.json';

import settingsSource from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Api/appsettings.json?raw';
import deviceCookie from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Api/Controllers/Base/DeviceCookie.cs?raw';
import refreshCookie from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Api/Controllers/Base/RefreshCookie.cs?raw';
import sessionCleanup from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Application/Authentication/Maintenance/RefreshTokenCleanupJob.cs?raw';
import unconfirmedCleanup from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Application/Authentication/Maintenance/UnconfirmedAccountCleanupJob.cs?raw';
import familyErrors from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Application/Families/FamilyErrors.cs?raw';
import vaultErrors from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Application/Vaults/VaultErrors.cs?raw';
import entities from '../../../../../VanaCosmin.Family/VanaCosmin.Family.Domain/Entities/Entities.cs?raw';
import {
  LEGAL_PAGES,
  type LegalBlock,
  type LegalDocumentName,
  type LegalText,
  operatorDetails,
} from '../common';

const settings = JSON.parse(settingsSource) as {
  JwtConfig: { refreshTokenLifetimeDays: number; maximumSessionDays: number };
  BreachedPasswordConfig: { apiBaseUrl: string };
  EmailConfig: { host: string };
  AuditConfig: { retentionMonths: number; requestInfoRetentionDays: number };
  ItemsConfig: { maxRevisions: number; trashRetentionDays: number };
  LoggingConfig: { retentionDays: number };
};
const constant = (source: string, name: string) =>
  new RegExp(`const \\w+ ${name} = "?([^";]+)"?;`).exec(source)?.[1];

const documents: Record<LegalDocumentName, LegalText> = { privacy, terms };
const names = Object.keys(documents) as LegalDocumentName[];

const textsOf = (block: LegalBlock): string[] => {
  if (typeof block === 'string') return [block];
  return 'list' in block ? block.list : [block.table.columns, ...block.table.rows].flat();
};
const labelsOf = (block: LegalBlock) =>
  typeof block === 'object' && 'table' in block
    ? block.table.rows.map(([first]) => first)
    : textsOf(block);
const sectionText = (name: LegalDocumentName, id: string) =>
  documents[name].sections
    .filter((section) => section.id === id)
    .flatMap(({ blocks }) => blocks)
    .flatMap(textsOf)
    .join('\n');
const row = (id: string, first: string) =>
  privacy.sections
    .find((section) => section.id === id)
    ?.blocks.flatMap((block) =>
      typeof block === 'object' && 'table' in block ? (block.table?.rows ?? []) : [],
    )
    .find(([what]) => what.startsWith(first))?.[1];

describe.each(names)('%s text', (name) => {
  const { lastChanged, intro, sections } = documents[name];

  it('has a date, an introduction and sections that can be linked to', () => {
    expect(lastChanged).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(lastChanged).toString()).not.toBe('Invalid Date');
    expect(intro).not.toBe('');
    expect(new Set(sections.map(({ id }) => id)).size).toBe(sections.length);
  });

  it('has no empty or repeated text and no incomplete table row', () => {
    for (const { title, blocks } of sections) {
      expect(title).not.toBe('');
      expect(blocks.length).toBeGreaterThan(0);
      const texts = blocks.flatMap(textsOf);
      expect(texts.filter((text) => !text.trim())).toEqual([]);
      const labels = blocks.flatMap(labelsOf);
      expect(new Set(labels).size).toBe(labels.length);
      for (const block of blocks) {
        if (typeof block === 'string' || !('table' in block)) continue;
        const { columns, rows } = block.table;
        expect(rows.filter((cells) => cells.length !== columns.length)).toEqual([]);
      }
    }
  });

  it('has a title and leads to the other page', () => {
    const { title, other } = LEGAL_PAGES[name];

    expect(translation).toHaveProperty(title);
    expect(other).not.toBe(name);
    expect(LEGAL_PAGES[other].other).toBe(name);
  });
});

describe('what the texts promise', () => {
  const { JwtConfig, AuditConfig, ItemsConfig, LoggingConfig } = settings;
  const sessionCleanupDays = Number(constant(sessionCleanup, 'RetentionDays'));
  const unconfirmedDays = Number(constant(unconfirmedCleanup, 'RetentionDays'));

  it('matches how long the server keeps vault contents', () => {
    expect(row('retention', 'Items in the trash')).toBe(`${ItemsConfig.trashRetentionDays} days`);
    expect(row('retention', 'Earlier versions')).toBe(`The last ${ItemsConfig.maxRevisions}`);
    expect(sectionText('terms', 'backup')).toContain(
      `in the trash for ${ItemsConfig.trashRetentionDays} days`,
    );
  });

  it('matches how long the server keeps logs', () => {
    const securityLog = row('retention', 'The security log');

    expect(securityLog).toContain(`${AuditConfig.retentionMonths} months`);
    expect(securityLog).toContain(`after ${AuditConfig.requestInfoRetentionDays} days`);
    expect(row('retention', 'The technical log')).toBe(`${LoggingConfig.retentionDays} days`);
    expect(sectionText('privacy', 'retention')).toContain(
      `The technical log is deleted after its ${LoggingConfig.retentionDays} days`,
    );
    expect(sectionText('terms', 'privacy')).toContain(
      `IP addresses are deleted after ${Math.max(AuditConfig.requestInfoRetentionDays, LoggingConfig.retentionDays)} days`,
    );
  });

  it('matches how long the server keeps accounts, devices and invitations', () => {
    const devices = row('retention', 'The devices');
    const unconfirmed = row('retention', 'An account whose email address');

    expect(devices).toContain(`${sessionCleanupDays} days after you sign out`);
    expect(devices).toContain(`for ${JwtConfig.refreshTokenLifetimeDays} days`);
    expect(devices).toContain(`for ${JwtConfig.maximumSessionDays} days at most`);
    expect(unconfirmed).toContain(`${unconfirmedDays} days.`);
    expect(unconfirmed).toContain(`up to ${unconfirmedDays + 2} days`);
    const invitations = row('retention', 'Family invitations');
    expect(row('retention', 'Invitations to a vault')).toBe(
      `${constant(vaultErrors, 'InvitationLifetimeDays')} days`,
    );
    expect(invitations).toContain(
      `for ${constant(familyErrors, 'InvitationLifetimeDays')} days at most`,
    );
    expect(invitations).toContain(`${constant(familyErrors, 'PlannedVaultsWindowDays')} more days`);
  });

  it('names the cookies and how long they last', () => {
    const cookies = sectionText('privacy', 'cookies');

    expect(cookies).toContain(`${constant(refreshCookie, 'Name')} keeps you signed in`);
    expect(cookies).toContain(`for ${JwtConfig.refreshTokenLifetimeDays} days`);
    expect(cookies).toContain(`for ${JwtConfig.maximumSessionDays} days at most`);
    expect(cookies).toContain(`${constant(deviceCookie, 'Name')} recognizes this browser`);
    expect(cookies).toContain(
      `${JwtConfig.maximumSessionDays + sessionCleanupDays} days after you last signed in`,
    );
  });

  it('names the services the server sends personal data to', () => {
    expect(settings.EmailConfig.host).toContain('brevo.com');
    expect(row('recipients', 'Brevo')).toBeDefined();
    expect(settings.BreachedPasswordConfig.apiBaseUrl).toContain('pwnedpasswords.com');
    expect(row('recipients', 'Have I Been Pwned')).toContain('first five characters');
  });

  it('matches the lock and clipboard times a new account starts with', () => {
    const text = sectionText('terms', 'privacy');

    expect(text).toContain(
      `after ${constant(entities, 'DefaultAutoLockMinutes')} minutes without activity`,
    );
    expect(text).toContain(`after ${constant(entities, 'DefaultClipboardClearSeconds')} seconds`);
  });

  it('asks people to export, and says which file the app can open', () => {
    const backup = sectionText('terms', 'backup');

    expect(backup).toContain('Export your data from time to time');
    expect(backup).toContain("Family Vault can't open this file for you yet");
  });
});

describe('operatorDetails', () => {
  it('needs both a name and a contact', () => {
    expect(operatorDetails(' Ana ', ' ana@example.com ')).toEqual({
      name: 'Ana',
      contact: 'ana@example.com',
    });
    expect(operatorDetails('Ana', '  ')).toBeUndefined();
    expect(operatorDetails('', 'ana@example.com')).toBeUndefined();
    expect(operatorDetails()).toBeUndefined();
  });
});

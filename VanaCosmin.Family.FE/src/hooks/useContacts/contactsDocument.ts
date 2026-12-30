import { z } from 'zod';

import {
  aadContacts,
  type ContactsDocument,
  encryptJson,
  fromBase64,
  type InvitationPlan,
  keyRing,
  type KnownVault,
  type PinnedContact,
  toBase64,
} from '~/crypto';

import { ContactsError } from './contactsError';

export type Contacts = ReadonlyMap<string, PinnedContact>;

export type KnownVaults = ReadonlyMap<string, KnownVault>;

export type InvitationPlans = ReadonlyMap<string, InvitationPlan>;

export interface ContactsData {
  contacts: Contacts;
  vaults: KnownVaults;
  forgotten: ReadonlyMap<string, string>;
  plans: InvitationPlans;
  version: number;
}

export interface ContactsOwner {
  accountKey: Uint8Array;
  userId: string;
  accountKeyVersion: number;
}

export const FINGERPRINT_PATTERN = /^(\d{5} ){7}\d{5}$/;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const pinnedContactSchema = z.object({
  fingerprint: z.string().regex(FINGERPRINT_PATTERN),
  trust: z.enum(['tofu', 'verified', 'rejected']),
  pinnedAt: z.string(),
  verifiedAt: z.string().optional(),
  email: z.string().optional(),
  formerEmail: z.string().optional(),
});

const knownVaultSchema = z.object({
  keyVersion: z.number().int().min(1),
  rosterVersion: z.number().int().min(1),
  keyHash: z.string().regex(/^[0-9a-f]{64}$/),
  managers: z.record(z.string().regex(GUID), z.string()),
  rosterHash: z.string().regex(/^[0-9a-f]{64}$/),
});

const invitationPlanSchema = z.object({
  email: z.string(),
  vaults: z.record(z.string().regex(GUID), z.enum(['View', 'Edit', 'Manage'])),
  savedAt: z.string(),
});

const contactsDocumentSchema = z.object({
  version: z.number().int().min(0).default(0),
  contacts: z.record(z.string().regex(GUID), pinnedContactSchema),
  vaults: z.record(z.string().regex(GUID), knownVaultSchema).optional(),
  forgotten: z.record(z.string().regex(GUID), z.string()).optional(),
  plans: z.record(z.string().regex(GUID), invitationPlanSchema).optional(),
});

const contactsAad = () => aadContacts(keyRing.userId, keyRing.accountKeyVersion);

const FIRST_VERSION = 1;

export const NO_CONTACTS: ContactsData = {
  contacts: new Map(),
  vaults: new Map(),
  forgotten: new Map(),
  plans: new Map(),
  version: 0,
};

export function decryptContactsData(blob: string | null): ContactsData {
  if (blob === null) throw new ContactsError('missing');
  try {
    const document = keyRing.decryptJsonWithAccountKey<unknown>(fromBase64(blob), contactsAad());
    const { version, contacts, vaults, forgotten, plans } = contactsDocumentSchema.parse(document);
    return {
      version,
      contacts: new Map(Object.entries(contacts)),
      vaults: new Map(Object.entries(vaults ?? {})),
      forgotten: new Map(Object.entries(forgotten ?? {})),
      plans: new Map(Object.entries(plans ?? {})),
    };
  } catch {
    throw new ContactsError('unreadable');
  }
}

export function openContacts(blob: string | null, seenVersion: number): ContactsData {
  const data = decryptContactsData(blob);
  if (data.version < seenVersion) throw new ContactsError('outdated');
  return data;
}

type ContactsContent = Pick<ContactsData, 'contacts' | 'vaults'> & Partial<ContactsData>;

const toDocument = ({
  contacts,
  vaults,
  forgotten,
  plans,
  version = FIRST_VERSION,
}: ContactsContent): ContactsDocument => ({
  version,
  contacts: Object.fromEntries(contacts),
  ...(vaults.size > 0 ? { vaults: Object.fromEntries(vaults) } : {}),
  ...(forgotten?.size ? { forgotten: Object.fromEntries(forgotten) } : {}),
  ...(plans?.size ? { plans: Object.fromEntries(plans) } : {}),
});

export const encryptContactsData = (data: ContactsContent): string =>
  toBase64(keyRing.encryptJsonWithAccountKey(toDocument(data), contactsAad()));

const FIRST_CONTACTS: ContactsContent = { ...NO_CONTACTS, version: FIRST_VERSION };

export const encryptContactsFor = (
  { accountKey, userId, accountKeyVersion }: ContactsOwner,
  data: ContactsContent = FIRST_CONTACTS,
): string =>
  toBase64(encryptJson(accountKey, toDocument(data), aadContacts(userId, accountKeyVersion)));

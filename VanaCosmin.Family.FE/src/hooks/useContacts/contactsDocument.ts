import { z } from 'zod';

import {
  aadContacts,
  type ContactsDocument,
  fromBase64,
  keyRing,
  type KnownVault,
  type PinnedContact,
  toBase64,
} from '~/crypto';

export type Contacts = ReadonlyMap<string, PinnedContact>;

export type KnownVaults = ReadonlyMap<string, KnownVault>;

export interface ContactsData {
  contacts: Contacts;
  vaults: KnownVaults;
}

export const FINGERPRINT_PATTERN = /^(\d{5} ){7}\d{5}$/;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const pinnedContactSchema = z.object({
  fingerprint: z.string().regex(FINGERPRINT_PATTERN),
  trust: z.enum(['tofu', 'verified', 'rejected']),
  pinnedAt: z.string(),
  verifiedAt: z.string().optional(),
  email: z.string().optional(),
});

const knownVaultSchema = z.object({
  keyVersion: z.number().int().min(1),
  rosterVersion: z.number().int().min(1),
  keyHash: z.string().regex(/^[0-9a-f]{64}$/),
  managers: z.record(z.string().regex(GUID), z.string()),
});

const contactsDocumentSchema = z.object({
  contacts: z.record(z.string().regex(GUID), pinnedContactSchema),
  vaults: z.record(z.string().regex(GUID), knownVaultSchema).optional(),
});

const contactsAad = () => aadContacts(keyRing.userId, keyRing.accountKeyVersion);

export function decryptContactsData(blob: string | null): ContactsData {
  if (blob === null) return { contacts: new Map(), vaults: new Map() };
  const document = keyRing.decryptJsonWithAccountKey<unknown>(fromBase64(blob), contactsAad());
  const { contacts, vaults } = contactsDocumentSchema.parse(document);
  return {
    contacts: new Map(Object.entries(contacts)),
    vaults: new Map(Object.entries(vaults ?? {})),
  };
}

export function encryptContactsData({ contacts, vaults }: ContactsData): string {
  const document: ContactsDocument = {
    contacts: Object.fromEntries(contacts),
    ...(vaults.size > 0 ? { vaults: Object.fromEntries(vaults) } : {}),
  };
  return toBase64(keyRing.encryptJsonWithAccountKey(document, contactsAad()));
}

export interface VaultMetadata {
  name: string;
  icon?: string;
  colour: string;
  type: 'personal' | 'shared' | 'family';
  owner: string;
}

export interface VaultRoster {
  members: {
    userId: string;
    permission: 'view' | 'edit' | 'manage';
    fingerprint: string;
    expiresAt?: string | null;
  }[];
  removed?: { userId: string; keyVersion: number }[];
}

export interface FolderName {
  name: string;
}

export type ContactTrust = 'tofu' | 'verified' | 'rejected';

export interface PinnedContact {
  fingerprint: string;
  trust: ContactTrust;
  pinnedAt: string;
  verifiedAt?: string;
  email?: string;
  formerEmail?: string;
}

export interface KnownVault {
  keyVersion: number;
  rosterVersion: number;
  keyHash: string;
  managers: Record<string, string>;
}

export interface ContactsDocument {
  version?: number;
  contacts: Record<string, PinnedContact>;
  vaults?: Record<string, KnownVault>;
  forgotten?: Record<string, string>;
}

export interface VaultMetadata {
  name: string;
  icon?: string;
  colour: string;
  type: 'personal' | 'shared' | 'family';
  owner: string;
}

export interface RosterStep {
  by: string;
  encPublicKey: string;
  sigPublicKey: string;
  keyVersion: number;
  rosterVersion: number;
  managers: Record<string, string>;
  content: string;
  previous: string | null;
  signature: string;
}

export interface RosterProof {
  by: string;
  encPublicKey: string;
  sigPublicKey: string;
  previous: string | null;
  signature: string;
  steps: RosterStep[];
}

export interface VaultRoster {
  members: {
    userId: string;
    permission: 'view' | 'edit' | 'manage';
    fingerprint: string;
    expiresAt?: string | null;
  }[];
  removed?: { userId: string; keyVersion: number }[];
  proof?: RosterProof;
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
  rosterHash: string;
}

export interface SeenItem {
  revision: number;
  accepted?: number;
}

export interface InvitationPlan {
  email: string;
  vaults: Record<string, 'View' | 'Edit' | 'Manage'>;
  savedAt: string;
}

export interface ContactsDocument {
  version?: number;
  contacts: Record<string, PinnedContact>;
  vaults?: Record<string, KnownVault>;
  items?: Record<string, SeenItem>;
  forgotten?: Record<string, string>;
  plans?: Record<string, InvitationPlan>;
}

import {
  aadVaultMetadata,
  aadVaultRoster,
  CryptoError,
  fromBase64,
  keyRing,
  type RosterHistory,
  type VaultMetadata,
} from '~/crypto';
import type { VaultResponse } from '~/store';
import { type Hue, hueFor, HUES } from '~/theme';

import {
  acceptedRoster,
  hasSealedGrant,
  hasUnfinishedRemoval,
  isOtherKey,
  isOutdatedKey,
  isRollback,
  metadataMatches,
  type OpenedRoster,
  openRoster,
  ownAccessDiffers,
  rememberVersions,
  type RemovedMember,
  type RosterMember,
  RosterRefusedError,
  type VaultProblem,
} from './integrity';

export const VAULT_ICONS = [
  'people',
  'tv',
  'car',
  'home',
  'work',
  'card',
  'school',
  'lock',
] as const;
export type VaultIcon = (typeof VAULT_ICONS)[number];

const DEFAULT_ICON: Record<VaultResponse['type'], VaultIcon> = {
  Personal: 'lock',
  Shared: 'people',
  Family: 'home',
};

export interface VaultSummary {
  id: string;
  name?: string;
  hue: Hue;
  icon: VaultIcon;
  type: VaultResponse['type'];
  ownerUserId: string | null;
  ownerName: string | null;
  ownerFamilyId: string | null;
  permission: VaultResponse['membership']['permission'];
  rotationPending: boolean;
  memberCount: number;
  rosterVersion: number;
  currentKeyVersion: number;
  rowVersion: string;
  roster: RosterMember[];
  removed: RemovedMember[];
  history: RosterHistory | undefined;
  problem?: VaultProblem;
}

export class OtherVaultKeyError extends CryptoError {
  constructor() {
    super('Another key is known for this version of the vault.');
    this.name = 'OtherVaultKeyError';
  }
}

export function ensureVaultKey(vault: VaultResponse, version: number) {
  if (isOutdatedKey(vault.id, version)) throw new CryptoError('The vault has a newer key.');
  if (!keyRing.hasVaultKey(vault.id, version)) loadVaultKey(vault, version);
  if (isOtherKey(vault.id, version, keyRing.vaultKeyHash(vault.id, version))) {
    keyRing.forgetVaultKey(vault.id, version);
    throw new OtherVaultKeyError();
  }
}

function loadVaultKey(vault: VaultResponse, version: number) {
  const membership = vault.membership;
  if (
    membership.status !== 'Active' ||
    !membership.encryptedVaultKey ||
    membership.keyVersion !== version ||
    membership.wrapType !== 'AccountKey'
  ) {
    throw new CryptoError('Vault key not available.');
  }

  keyRing.loadOwnVaultKey(vault.id, version, fromBase64(membership.encryptedVaultKey));
}

const hueOfColour = (colour: unknown): Hue | undefined =>
  (Object.keys(HUES) as Hue[]).find(
    (hue) => HUES[hue].toLowerCase() === String(colour).toLowerCase(),
  );

const iconOf = (icon: unknown, type: VaultResponse['type']): VaultIcon =>
  VAULT_ICONS.find((known) => known === icon) ?? DEFAULT_ICON[type];

export function summarizeVault(vault: VaultResponse): VaultSummary {
  const summary: VaultSummary = {
    id: vault.id,
    hue: hueFor(vault.id),
    icon: DEFAULT_ICON[vault.type],
    type: vault.type,
    ownerUserId: vault.ownerUserId,
    ownerName: vault.ownerName ?? null,
    ownerFamilyId: vault.ownerFamilyId,
    permission: vault.membership.permission,
    rotationPending: vault.rotationPending,
    memberCount: vault.memberCount,
    rosterVersion: vault.rosterVersion,
    currentKeyVersion: vault.currentKeyVersion,
    rowVersion: vault.rowVersion,
    roster: [],
    removed: [],
    history: undefined,
  };

  if (isRollback(vault)) return { ...summary, problem: 'rollback' };

  try {
    ensureVaultKey(vault, vault.currentKeyVersion);
  } catch (error) {
    if (hasSealedGrant(vault)) return { ...summary, problem: 'checkingKey' };
    return { ...summary, problem: error instanceof OtherVaultKeyError ? 'otherKey' : 'noKey' };
  }

  let metadata: VaultMetadata;
  let opened: OpenedRoster;
  try {
    metadata = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      vault.id,
      vault.currentKeyVersion,
      fromBase64(vault.encryptedMetadata),
      aadVaultMetadata(vault.id, vault.currentKeyVersion),
    );
    opened = openRoster(
      {
        vaultId: vault.id,
        keyVersion: vault.currentKeyVersion,
        rosterVersion: vault.rosterVersion,
      },
      keyRing.decryptJsonWithVaultKey<unknown>(
        vault.id,
        vault.currentKeyVersion,
        fromBase64(vault.encryptedRoster),
        aadVaultRoster(vault.id, vault.currentKeyVersion, vault.rosterVersion),
      ),
    );
  } catch (error) {
    return {
      ...summary,
      problem: error instanceof RosterRefusedError ? 'rosterRefused' : 'unreadable',
    };
  }

  if (!metadataMatches(vault, metadata)) return { ...summary, problem: 'mismatch' };
  const { members: roster, removed, history } = opened;
  if (ownAccessDiffers(vault, roster, new Date())) return { ...summary, problem: 'accessDiffers' };
  rememberVersions(
    vault,
    keyRing.vaultKeyHash(vault.id, vault.currentKeyVersion),
    acceptedRoster(vault.rosterVersion, roster, history),
  );
  keyRing.forgetKeysBefore(vault.id, vault.currentKeyVersion);

  return {
    ...summary,
    name: typeof metadata.name === 'string' && metadata.name ? metadata.name : undefined,
    hue: hueOfColour(metadata.colour) ?? summary.hue,
    icon: iconOf(metadata.icon, vault.type),
    rotationPending:
      vault.rotationPending || hasUnfinishedRemoval({ ...summary, roster, removed }, new Date()),
    roster,
    removed,
    history,
  };
}

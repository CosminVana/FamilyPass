import { v4 as uuidv4 } from 'uuid';

import {
  aadOwnVaultKey,
  aadVaultMetadata,
  aadVaultRoster,
  encryptJson,
  generateVaultKey,
  keyRing,
  type RosterHistory,
  signRoster,
  toBase64,
  type VaultMetadata,
  type VaultRoster,
  wipe,
} from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import type { VaultIcon, VaultSummary } from '~/hooks/useVaultSummaries';
import type { CreateVaultInput, LeaveVaultInput } from '~/store';
import { type Hue, HUES } from '~/theme';

const INITIAL_VERSION = 1;

export interface VaultDetails {
  name: string;
  hue: Hue;
  icon: VaultIcon;
}

export interface NewVault {
  request: CreateVaultInput;
  vaultKey: Uint8Array;
  roster: VaultRoster;
  history: RosterHistory;
}

export function buildNewVault(details: VaultDetails, familyId?: string): NewVault {
  const userId = keyRing.userId;
  const id = uuidv4();
  const vaultKey = generateVaultKey();
  try {
    const metadata: VaultMetadata = {
      name: details.name,
      icon: details.icon,
      colour: HUES[details.hue],
      type: familyId ? 'family' : 'shared',
      owner: familyId ?? userId,
    };
    const { document: roster, history } = signRoster(
      { vaultId: id, keyVersion: INITIAL_VERSION, rosterVersion: INITIAL_VERSION },
      [{ userId, permission: 'manage', fingerprint: ownFingerprint() }],
      [],
      keyRing,
    );
    return {
      vaultKey,
      roster,
      history,
      request: {
        id,
        ...(familyId ? { type: 'Family', familyId } : { type: 'Shared' }),
        encryptedMetadata: toBase64(
          encryptJson(vaultKey, metadata, aadVaultMetadata(id, INITIAL_VERSION)),
        ),
        encryptedRoster: toBase64(
          encryptJson(vaultKey, roster, aadVaultRoster(id, INITIAL_VERSION, INITIAL_VERSION)),
        ),
        rosterVersion: INITIAL_VERSION,
        ownVaultKey: toBase64(
          keyRing.encryptWithAccountKey(vaultKey, aadOwnVaultKey(id, INITIAL_VERSION, userId)),
        ),
      },
    };
  } catch (error) {
    wipe(vaultKey);
    throw error;
  }
}

export function encryptVaultMetadata(vault: VaultSummary, details: VaultDetails): string {
  const owner = vault.type === 'Family' ? vault.ownerFamilyId : vault.ownerUserId;
  const metadata: VaultMetadata = {
    name: details.name,
    icon: details.icon,
    colour: HUES[details.hue],
    type: vault.type.toLowerCase() as VaultMetadata['type'],
    owner: owner ?? '',
  };
  return toBase64(
    keyRing.encryptJsonWithVaultKey(
      vault.id,
      vault.currentKeyVersion,
      metadata,
      aadVaultMetadata(vault.id, vault.currentKeyVersion),
    ),
  );
}

export function buildHandOver(
  vault: VaultSummary,
  newOwnerUserId: string,
): Required<LeaveVaultInput> {
  return {
    vaultId: vault.id,
    handOver: {
      newOwnerUserId,
      encryptedMetadata: encryptVaultMetadata(
        { ...vault, ownerUserId: newOwnerUserId },
        { name: vault.name ?? '', hue: vault.hue, icon: vault.icon },
      ),
      keyVersion: vault.currentKeyVersion,
      rowVersion: vault.rowVersion,
    },
  };
}

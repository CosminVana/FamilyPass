import { z } from 'zod';

import { keyRing, normalizeGuid, type VaultMetadata, type VaultRoster } from '~/crypto';
import type { VaultMemberResponse, VaultResponse } from '~/store';

export type VaultProblem =
  | 'noKey'
  | 'checkingKey'
  | 'keyCheckFailed'
  | 'needsApproval'
  | 'granterChanged'
  | 'keyRefused'
  | 'unreadable'
  | 'mismatch'
  | 'rollback';

export type RosterMember = VaultRoster['members'][number];
export type RemovedMember = NonNullable<VaultRoster['removed']>[number];

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const rosterSchema = z.object({
  members: z.array(
    z.object({
      userId: z.string().regex(USER_ID),
      permission: z.enum(['view', 'edit', 'manage']),
      fingerprint: z.string(),
      expiresAt: z.string().nullish(),
    }),
  ),
  removed: z
    .array(z.object({ userId: z.string().regex(USER_ID), keyVersion: z.number().int().min(0) }))
    .default([]),
});

export const accessEnded = (entry: RosterMember, now: Date) =>
  !!entry.expiresAt && new Date(entry.expiresAt).getTime() <= now.getTime();

export interface VaultPeopleRecord {
  roster: readonly RosterMember[];
  removed: readonly RemovedMember[];
  currentKeyVersion: number;
}

const mayHoldCurrentKey = (vault: VaultPeopleRecord) =>
  vault.removed.filter((entry) => entry.keyVersion >= vault.currentKeyVersion);

export const hasUnfinishedRemoval = (
  vault: VaultPeopleRecord & { memberCount: number },
  now: Date,
) =>
  vault.roster.length > vault.memberCount ||
  vault.roster.some((entry) => accessEnded(entry, now)) ||
  mayHoldCurrentKey(vault).length > 0;

type ListedPerson = Pick<VaultMemberResponse, 'userId'>;

export function missingFromServer(
  roster: readonly RosterMember[],
  members: readonly ListedPerson[],
): RosterMember[] {
  const onServer = new Set(members.map((member) => normalizeGuid(member.userId)));
  return roster.filter((entry) => !onServer.has(normalizeGuid(entry.userId)));
}

export function peopleLosingAccess(
  vault: VaultPeopleRecord,
  members: readonly ListedPerson[],
  now: Date,
): string[] {
  const gone = [
    ...missingFromServer(vault.roster, members),
    ...vault.roster.filter((entry) => accessEnded(entry, now)),
  ];
  return [
    ...new Set([...gone, ...mayHoldCurrentKey(vault)].map((entry) => normalizeGuid(entry.userId))),
  ];
}

export const hasSealedGrant = (vault: VaultResponse) =>
  vault.membership.status === 'Active' &&
  vault.membership.wrapType === 'SealedBox' &&
  !!vault.membership.encryptedVaultKey &&
  vault.membership.keyVersion === vault.currentKeyVersion;

export function metadataMatches(vault: VaultResponse, metadata: VaultMetadata): boolean {
  const owner = vault.type === 'Family' ? vault.ownerFamilyId : vault.ownerUserId;
  return (
    !!metadata &&
    typeof metadata === 'object' &&
    metadata.type === vault.type.toLowerCase() &&
    !!owner &&
    typeof metadata.owner === 'string' &&
    metadata.owner.toLowerCase() === owner.toLowerCase()
  );
}

const seen = new Map<string, { roster: number; key: number }>();

keyRing.onLocked(() => seen.clear());
keyRing.onUnlocked(() => seen.clear());

export function isRollback(
  vault: Pick<VaultResponse, 'id' | 'rosterVersion' | 'currentKeyVersion'>,
) {
  const highest = seen.get(normalizeGuid(vault.id));
  return (
    !!highest && (vault.rosterVersion < highest.roster || vault.currentKeyVersion < highest.key)
  );
}

export const isOutdatedKey = (vaultId: string, version: number) =>
  version < (seen.get(normalizeGuid(vaultId))?.key ?? 0);

export function rememberVersions(
  vault: Pick<VaultResponse, 'id' | 'rosterVersion' | 'currentKeyVersion'>,
) {
  const id = normalizeGuid(vault.id);
  const highest = seen.get(id);
  seen.set(id, {
    roster: Math.max(highest?.roster ?? 0, vault.rosterVersion),
    key: Math.max(highest?.key ?? 0, vault.currentKeyVersion),
  });
}

export type MemberIssue = 'notInRoster' | 'permissionDiffers' | 'removed';

export function rosterIssues(
  roster: readonly RosterMember[],
  members: readonly Pick<VaultMemberResponse, 'userId' | 'permission'>[],
  removed: readonly RemovedMember[] = [],
): Map<string, MemberIssue> {
  const byId = new Map(roster.map((entry) => [entry.userId.toLowerCase(), entry]));
  const removedIds = new Set(removed.map((entry) => entry.userId.toLowerCase()));
  const issues = new Map<string, MemberIssue>();
  for (const member of members) {
    const id = member.userId.toLowerCase();
    const entry = byId.get(id);
    if (!entry) issues.set(id, removedIds.has(id) ? 'removed' : 'notInRoster');
    else if (entry.permission !== member.permission.toLowerCase())
      issues.set(id, 'permissionDiffers');
  }
  return issues;
}

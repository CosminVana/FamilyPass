import {
  aadVaultMetadata,
  aadVaultRoster,
  type CandidateVaultKey,
  checkRoster,
  fromBase64,
  grantSignatureMessage,
  isRosterSigner,
  keyRing,
  type KnownVault,
  normalizeGuid,
  toBase64,
  type VaultMetadata,
  verify,
} from '~/crypto';
import { canShareWith, type PersonState, type ResolvedPerson } from '~/hooks/useContacts';
import {
  accessEnded,
  isRollback,
  metadataMatches,
  type OpenedRoster,
  openRoster,
  type RosterMember,
  rosterSchema,
} from '~/hooks/useVaultSummaries';
import type { VaultResponse } from '~/store';

export type ConfirmationDecision = 'confirm' | 'notInRoster' | 'fingerprintMismatch' | 'blocked';

export function confirmationDecision(
  roster: readonly RosterMember[],
  userId: string,
  currentFingerprint: string,
  state: PersonState,
  now = new Date(),
): ConfirmationDecision {
  const entry = roster.find((member) => normalizeGuid(member.userId) === normalizeGuid(userId));
  if (!entry) return 'notInRoster';
  if (entry.fingerprint !== currentFingerprint) return 'fingerprintMismatch';
  return canShareWith(state) && !accessEnded(entry, now) ? 'confirm' : 'blocked';
}

export interface Grant {
  encryptedVaultKey: string;
  grantSignature: string;
}

export function buildGrant(
  vaultId: string,
  keyVersion: number,
  recipientUserId: string,
  recipientEncPublicKey: Uint8Array,
): Grant {
  const sealed = keyRing.sealVaultKeyFor(vaultId, keyVersion, recipientEncPublicKey);
  const signature = keyRing.sign(
    grantSignatureMessage(vaultId, keyVersion, recipientUserId, recipientEncPublicKey, sealed),
  );
  return { encryptedVaultKey: toBase64(sealed), grantSignature: toBase64(signature) };
}

export function verifyGrant(
  vaultId: string,
  keyVersion: number,
  recipientUserId: string,
  recipientEncPublicKey: Uint8Array,
  sealed: Uint8Array,
  signature: Uint8Array,
  granterSigPublicKey: Uint8Array,
): boolean {
  if (signature.length !== 64 || granterSigPublicKey.length !== 32) return false;
  try {
    return verify(
      signature,
      grantSignatureMessage(vaultId, keyVersion, recipientUserId, recipientEncPublicKey, sealed),
      granterSigPublicKey,
    );
  } catch {
    return false;
  }
}

export type GrantRosterProblem = 'selfNotListed' | 'granterNotManager';

export function grantRosterProblem(
  roster: readonly RosterMember[],
  selfId: string,
  granterId: string,
  granterFingerprint: string,
): GrantRosterProblem | undefined {
  const find = (id: string) =>
    roster.find((member) => normalizeGuid(member.userId) === normalizeGuid(id));
  if (!find(selfId)) return 'selfNotListed';
  const granter = find(granterId);
  if (granter?.permission !== 'manage' || granter.fingerprint !== granterFingerprint)
    return 'granterNotManager';
  return undefined;
}

export type GrantRefusal =
  | 'personalVault'
  | 'untrustedGranter'
  | 'granterKeysChanged'
  | 'badSignature'
  | 'badKey'
  | 'metadataMismatch'
  | 'rosterRefused'
  | 'rollback'
  | 'keyConflict';

export type GrantApprovalReason = 'newPerson' | 'notKnownManager';

export type GrantCheck =
  | { status: 'accepted' }
  | { status: 'refused'; reason: GrantRefusal }
  | { status: 'needsApproval'; reason: GrantApprovalReason };

export type GrantResult =
  | { status: 'accepted'; saved: boolean }
  | { status: 'refused'; reason: GrantRefusal; granter?: ResolvedPerson }
  | { status: 'needsApproval'; reason: GrantApprovalReason; granter: ResolvedPerson }
  | { status: 'failed' }
  | { status: 'notApplicable' };

const refused = (reason: GrantRefusal): GrantCheck => ({ status: 'refused', reason });

function candidateProblem(
  candidate: CandidateVaultKey,
  vault: VaultResponse,
  granter: ResolvedPerson,
  known: KnownVault | undefined,
): GrantRefusal | undefined {
  const { id, currentKeyVersion: version, rosterVersion } = vault;
  try {
    const metadata = candidate.decryptJson<VaultMetadata>(
      fromBase64(vault.encryptedMetadata),
      aadVaultMetadata(id, version),
    );
    if (!metadataMatches(vault, metadata)) return 'metadataMismatch';
  } catch {
    return 'metadataMismatch';
  }
  try {
    const roster = rosterSchema.parse(
      candidate.decryptJson<unknown>(
        fromBase64(vault.encryptedRoster),
        aadVaultRoster(id, version, rosterVersion),
      ),
    );
    const check = checkRoster({ vaultId: id, keyVersion: version, rosterVersion }, roster, known);
    const approvalDecides =
      check.status === 'refused' &&
      check.reason === 'unknownSigner' &&
      !!known &&
      version > known.keyVersion &&
      isRosterSigner(roster, granter.userId, granter.fingerprint);
    if (check.status !== 'signed' && !approvalDecides) return 'rosterRefused';
    return grantRosterProblem(roster.members, keyRing.userId, granter.userId, granter.fingerprint)
      ? 'rosterRefused'
      : undefined;
  } catch {
    return 'rosterRefused';
  }
}

export function grantApproval(
  granter: Pick<ResolvedPerson, 'userId' | 'fingerprint' | 'state'>,
  keyVersion: number,
  known: KnownVault | undefined,
): GrantApprovalReason | undefined {
  if (known) {
    if (keyVersion === known.keyVersion) return undefined;
    if (known.managers[normalizeGuid(granter.userId)] === granter.fingerprint) return undefined;
  }
  if (granter.state === 'new') return 'newPerson';
  return known ? 'notKnownManager' : undefined;
}

export function openVerifiedGrant(
  vault: VaultResponse,
  granter: ResolvedPerson,
  known?: KnownVault,
): GrantCheck {
  const { id, currentKeyVersion: version, rosterVersion, membership } = vault;
  if (vault.type === 'Personal') return refused('personalVault');
  if (!canShareWith(granter.state)) return refused('granterKeysChanged');

  let sealed: Uint8Array;
  let signature: Uint8Array;
  try {
    sealed = fromBase64(membership.encryptedVaultKey ?? '');
    signature = fromBase64(membership.grantSignature ?? '');
  } catch {
    return refused('badSignature');
  }
  if (
    !verifyGrant(
      id,
      version,
      keyRing.userId,
      keyRing.encPublicKey,
      sealed,
      signature,
      granter.sigPublicKey,
    )
  )
    return refused('badSignature');

  if (
    isRollback(vault) ||
    (known && (version < known.keyVersion || rosterVersion < known.rosterVersion))
  )
    return refused('rollback');

  let result: GrantCheck = { status: 'accepted' };
  const check = (candidate: CandidateVaultKey) => {
    const problem = candidateProblem(candidate, vault, granter, known);
    const approval = grantApproval(granter, version, known);
    if (known && version === known.keyVersion && candidate.hash !== known.keyHash)
      result = refused('keyConflict');
    else if (problem) result = refused(problem);
    else if (approval) result = { status: 'needsApproval', reason: approval };
    return result.status === 'accepted';
  };
  try {
    if (keyRing.acceptSealedVaultKey(id, version, sealed, check) === 'conflict')
      return refused('keyConflict');
  } catch {
    return refused('badKey');
  }
  return result;
}

export function decryptRoster(
  vaultId: string,
  keyVersion: number,
  rosterVersion: number,
  encryptedRoster: string,
): OpenedRoster {
  return openRoster(
    { vaultId, keyVersion, rosterVersion },
    keyRing.decryptJsonWithVaultKey<unknown>(
      vaultId,
      keyVersion,
      fromBase64(encryptedRoster),
      aadVaultRoster(vaultId, keyVersion, rosterVersion),
    ),
  );
}

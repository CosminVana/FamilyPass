import {
  aadFolder,
  aadItem,
  aadItemKey,
  aadOwnVaultKey,
  aadVaultMetadata,
  aadVaultRoster,
  CryptoError,
  decrypt,
  decryptJson,
  encrypt,
  encryptJson,
  fromBase64,
  generateItemKey,
  generateVaultKey,
  grantSignatureMessage,
  keyRing,
  normalizeGuid,
  type RosterHistory,
  sealVaultKey,
  signRoster,
  toBase64,
  type VaultMetadata,
  wipe,
} from '~/crypto';
import { itemPayloadSchema, type ItemType } from '~/features/VaultData';
import { type PersonState } from '~/hooks/useContacts';
import {
  canSignRoster,
  confirmationDecision,
  decryptRoster,
  withRemoved,
} from '~/hooks/useVaultMembers';
import {
  accessEnded,
  type OpenedRoster,
  type RemovedMember,
  type RosterMember,
  RosterRefusedError,
} from '~/hooks/useVaultSummaries';
import type { RotateVaultInput, VaultMemberResponse, VaultRotationSnapshotResponse } from '~/store';

export interface RotationRecipient {
  userId: string;
  name: string;
  email: string | null;
  encPublicKey: Uint8Array;
  fingerprint: string;
  state: PersonState;
}

export type RotationStopReason =
  | 'notInRoster'
  | 'keyChanged'
  | 'stillListed'
  | 'listChanged'
  | 'contactsUnavailable'
  | 'outdated'
  | 'otherKey'
  | 'unpinned'
  | 'rosterRefused'
  | 'notManager'
  | 'personalShared';

export interface RotationQuestion {
  reason: 'unpinned' | 'keyChanged';
  vaultId: string;
  userId: string;
  name: string;
  recipient?: RotationRecipient;
}

export class RotationStop extends Error {
  readonly reason: RotationStopReason;
  readonly personName: string;
  readonly question?: RotationQuestion;

  constructor(reason: RotationStopReason, personName: string, question?: RotationQuestion) {
    super(`Rotation stopped: ${reason}.`);
    this.name = 'RotationStop';
    this.reason = reason;
    this.personName = personName;
    this.question = question;
  }
}

export interface ReportItem {
  id: string;
  type: ItemType;
  title: string;
  username: string;
  url: string | null;
  deleted: boolean;
}

export interface BuiltRotation {
  request: RotateVaultInput;
  vaultKey: Uint8Array;
  itemKeys: Map<string, Uint8Array>;
  roster: RosterMember[];
  history: RosterHistory;
  report: ReportItem[];
  unreadable: number;
}

export interface RotationIdentity {
  wrapOwnVaultKey(vaultKey: Uint8Array, vaultId: string, version: number): Uint8Array;
  sign(message: string): Uint8Array;
  fingerprint?: string;
}

const keyRingIdentity: RotationIdentity = {
  wrapOwnVaultKey: (vaultKey, vaultId, version) =>
    keyRing.encryptWithAccountKey(vaultKey, aadOwnVaultKey(vaultId, version, keyRing.userId)),
  sign: (message) => keyRing.sign(message),
};

const nameOf = (member: { displayName: string | null; email: string }) =>
  member.displayName?.trim() || member.email;

export interface RotationLimits {
  removed?: readonly string[];
  confirmed?: readonly string[];
  personal?: boolean;
}

const askAbout = (question: RotationQuestion) =>
  new RotationStop(question.reason, question.name, question);

function openCurrentRoster(vaultId: string, snapshot: VaultRotationSnapshotResponse): OpenedRoster {
  try {
    return decryptRoster(
      vaultId,
      snapshot.currentKeyVersion,
      snapshot.rosterVersion,
      snapshot.encryptedRoster,
    );
  } catch (error) {
    if (error instanceof RosterRefusedError) throw new RotationStop('rosterRefused', '');
    throw error;
  }
}

function saysPersonal(vaultId: string, snapshot: VaultRotationSnapshotResponse) {
  try {
    const metadata = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      vaultId,
      snapshot.currentKeyVersion,
      fromBase64(snapshot.encryptedMetadata),
      aadVaultMetadata(vaultId, snapshot.currentKeyVersion),
    );
    return metadata.type === 'personal';
  } catch {
    return false;
  }
}

function recipientStop(
  vaultId: string,
  roster: readonly RosterMember[],
  members: readonly VaultMemberResponse[],
  recipients: ReadonlyMap<string, RotationRecipient>,
): RotationStop | undefined {
  const selfId = normalizeGuid(keyRing.userId);
  for (const member of members) {
    const userId = normalizeGuid(member.userId);
    if (member.status !== 'Active' || userId === selfId) continue;
    const recipient = recipients.get(userId);
    const about = { vaultId: normalizeGuid(vaultId), userId, name: nameOf(member), recipient };
    if (
      !recipient ||
      confirmationDecision(roster, userId, recipient.fingerprint, recipient.state) !== 'confirm'
    )
      return askAbout({ ...about, reason: 'keyChanged' });
    if (recipient.state === 'new') return askAbout({ ...about, reason: 'unpinned' });
  }
  return undefined;
}

export function memberListStop(
  roster: { members: readonly RosterMember[]; removed: readonly RemovedMember[] },
  members: readonly VaultMemberResponse[],
  limits: RotationLimits = {},
  now = new Date(),
): RotationStop | undefined {
  const selfId = normalizeGuid(keyRing.userId);
  const listed = new Map(roster.members.map((entry) => [normalizeGuid(entry.userId), entry]));
  const recorded = new Set(roster.removed.map((entry) => normalizeGuid(entry.userId)));
  const removed = new Set((limits.removed ?? []).map(normalizeGuid));

  for (const member of members) {
    const id = normalizeGuid(member.userId);
    const entry = listed.get(id);
    const gone = entry ? id !== selfId && accessEnded(entry, now) : recorded.has(id);
    if (removed.has(id) || gone) return new RotationStop('stillListed', nameOf(member));
    if (!entry) return new RotationStop('notInRoster', nameOf(member));
  }

  if (limits.confirmed) {
    const confirmed = new Set(limits.confirmed.map(normalizeGuid));
    const holders = members.filter((member) => member.status === 'Active');
    const unexpected = holders.find((member) => !confirmed.has(normalizeGuid(member.userId)));
    if (unexpected || holders.length !== confirmed.size)
      return new RotationStop('listChanged', unexpected ? nameOf(unexpected) : '');
  }
  return undefined;
}

export function buildRotation(
  vaultId: string,
  snapshot: VaultRotationSnapshotResponse,
  recipients: ReadonlyMap<string, RotationRecipient>,
  identity: RotationIdentity = keyRingIdentity,
  limits: RotationLimits = {},
): BuiltRotation {
  const oldVersion = snapshot.currentKeyVersion;
  const newVersion = oldVersion + 1;
  const rosterVersion = snapshot.rosterVersion + 1;
  const selfId = normalizeGuid(keyRing.userId);
  const roster = openCurrentRoster(vaultId, snapshot);
  const isOther = (entry: { userId: string }) => normalizeGuid(entry.userId) !== selfId;
  if (
    (limits.personal || saysPersonal(vaultId, snapshot)) &&
    (roster.members.some(isOther) || snapshot.members.some(isOther))
  )
    throw new RotationStop('personalShared', '');
  if (!canSignRoster(roster.members)) throw new RotationStop('notManager', '');
  const stop =
    memberListStop(roster, snapshot.members, limits) ??
    recipientStop(vaultId, roster.members, snapshot.members, recipients);
  if (stop) throw stop;

  const vaultKey = generateVaultKey();
  const itemKeys = new Map<string, Uint8Array>();
  let unreadable = 0;
  try {
    const reencrypt = (
      key: Uint8Array,
      newKey: Uint8Array,
      blob: string,
      oldAad: string,
      newAad: string,
    ) => {
      let plaintext: Uint8Array | undefined;
      try {
        plaintext = decrypt(key, fromBase64(blob), oldAad);
      } catch {
        unreadable += 1;
        return blob;
      }
      try {
        return toBase64(encrypt(newKey, plaintext, newAad));
      } finally {
        wipe(plaintext);
      }
    };

    const openWithOldVaultKey = (version: number, blob: string, aad: string) => {
      if (version !== oldVersion) throw new CryptoError('Not under the current vault key.');
      return keyRing.decryptWithVaultKey(vaultId, version, fromBase64(blob), aad);
    };

    const reencryptUnderVault = (blob: string, version: number, oldAad: string, newAad: string) => {
      let plaintext: Uint8Array | undefined;
      try {
        plaintext = openWithOldVaultKey(version, blob, oldAad);
      } catch {
        unreadable += 1;
        return blob;
      }
      try {
        return toBase64(encrypt(vaultKey, plaintext, newAad));
      } finally {
        wipe(plaintext);
      }
    };

    const report: ReportItem[] = [];
    const items = snapshot.items.map((item) => {
      const newItemKey = generateItemKey();
      itemKeys.set(normalizeGuid(item.id), newItemKey);
      let oldItemKey: Uint8Array | undefined;
      try {
        oldItemKey = openWithOldVaultKey(
          item.itemKeyVaultKeyVersion,
          item.encryptedItemKey,
          aadItemKey(vaultId, item.id, item.itemKeyVaultKeyVersion),
        );
      } catch {
        oldItemKey = undefined;
      }

      const payloadOf = (revision: number, blob: string) => {
        if (!oldItemKey) {
          unreadable += 1;
          return blob;
        }
        const aad = aadItem(item.id, revision);
        return reencrypt(oldItemKey, newItemKey, blob, aad, aad);
      };

      if (oldItemKey) {
        try {
          const parsed = itemPayloadSchema.safeParse(
            decryptJson<unknown>(
              oldItemKey,
              fromBase64(item.encryptedPayload),
              aadItem(item.id, item.revision),
            ),
          );
          if (parsed.success) {
            report.push({
              id: item.id,
              type: parsed.data.type,
              title: parsed.data.title,
              username: parsed.data.username,
              url: parsed.data.urls[0] ?? null,
              deleted: !!item.deletedAt,
            });
          }
        } catch {}
      }

      try {
        return {
          id: item.id,
          revision: item.revision,
          encryptedItemKey: toBase64(
            encrypt(vaultKey, newItemKey, aadItemKey(vaultId, item.id, newVersion)),
          ),
          encryptedPayload: payloadOf(item.revision, item.encryptedPayload),
          revisions: item.revisions.map((revision) => ({
            revision: revision.revision,
            encryptedPayload: payloadOf(revision.revision, revision.encryptedPayload),
          })),
        };
      } finally {
        wipe(oldItemKey);
      }
    });

    const folders = snapshot.folders.map((folder) => ({
      id: folder.id,
      encryptedName: reencryptUnderVault(
        folder.encryptedName,
        folder.keyVersion,
        aadFolder(vaultId, folder.id, folder.keyVersion),
        aadFolder(vaultId, folder.id, newVersion),
      ),
    }));

    const encryptedMetadata = reencryptUnderVault(
      snapshot.encryptedMetadata,
      oldVersion,
      aadVaultMetadata(vaultId, oldVersion),
      aadVaultMetadata(vaultId, newVersion),
    );

    const onServer = new Set(snapshot.members.map((member) => normalizeGuid(member.userId)));
    const remaining: RosterMember[] = roster.members
      .filter((entry) => onServer.has(normalizeGuid(entry.userId)))
      .map((entry) =>
        identity.fingerprint && normalizeGuid(entry.userId) === selfId
          ? { ...entry, fingerprint: identity.fingerprint }
          : entry,
      );
    const removed = [
      ...roster.members
        .map((entry) => entry.userId)
        .filter((userId) => !onServer.has(normalizeGuid(userId))),
      ...(limits.removed ?? []),
    ].reduce((list, userId) => withRemoved(list, userId, oldVersion), roster.removed);
    const signed = signRoster(
      { vaultId, keyVersion: newVersion, rosterVersion },
      remaining,
      removed,
      keyRing,
      roster.history,
    );
    const encryptedRoster = toBase64(
      encryptJson(vaultKey, signed.document, aadVaultRoster(vaultId, newVersion, rosterVersion)),
    );

    const members = snapshot.members
      .filter((member) => member.status === 'Active')
      .map((member): RotateVaultInput['members'][number] => {
        const id = normalizeGuid(member.userId);
        if (id === selfId) {
          return {
            userId: member.userId,
            wrapType: 'AccountKey',
            encryptedVaultKey: toBase64(identity.wrapOwnVaultKey(vaultKey, vaultId, newVersion)),
            grantSignature: null,
          };
        }
        const recipient = recipients.get(id)!;
        const sealed = sealVaultKey(vaultId, newVersion, vaultKey, recipient.encPublicKey);
        const signature = identity.sign(
          grantSignatureMessage(vaultId, newVersion, member.userId, recipient.encPublicKey, sealed),
        );
        return {
          userId: member.userId,
          wrapType: 'SealedBox',
          encryptedVaultKey: toBase64(sealed),
          grantSignature: toBase64(signature),
        };
      });

    return {
      vaultKey,
      itemKeys,
      roster: remaining,
      history: signed.history,
      report,
      unreadable,
      request: {
        vaultId,
        expectedKeyVersion: oldVersion,
        newKeyVersion: newVersion,
        encryptedMetadata,
        encryptedRoster,
        rosterVersion,
        members,
        items,
        folders,
      },
    };
  } catch (error) {
    wipe(vaultKey, ...itemKeys.values());
    throw error;
  }
}

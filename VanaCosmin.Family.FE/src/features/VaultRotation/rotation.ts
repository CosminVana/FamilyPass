import {
  aadFolder,
  aadItem,
  aadItemKey,
  aadOwnVaultKey,
  aadVaultMetadata,
  aadVaultRoster,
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
  sealVaultKey,
  toBase64,
  wipe,
} from '~/crypto';
import { itemPayloadSchema, type ItemType } from '~/features/VaultData';
import { type PersonState } from '~/hooks/useContacts';
import { confirmationDecision, decryptRoster } from '~/hooks/useVaultMembers';
import type { RosterMember } from '~/hooks/useVaultSummaries';
import type { RotateVaultInput, VaultRotationSnapshotResponse } from '~/store';

export interface RotationRecipient {
  userId: string;
  name: string;
  encPublicKey: Uint8Array;
  fingerprint: string;
  state: PersonState;
}

export type RotationStopReason = 'notInRoster' | 'keyChanged';

export class RotationStop extends Error {
  readonly reason: RotationStopReason;
  readonly personName: string;

  constructor(reason: RotationStopReason, personName: string) {
    super(`Rotation stopped: ${reason}.`);
    this.name = 'RotationStop';
    this.reason = reason;
    this.personName = personName;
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

export function buildRotation(
  vaultId: string,
  snapshot: VaultRotationSnapshotResponse,
  recipients: ReadonlyMap<string, RotationRecipient>,
  identity: RotationIdentity = keyRingIdentity,
): BuiltRotation {
  const oldVersion = snapshot.currentKeyVersion;
  const newVersion = oldVersion + 1;
  const rosterVersion = snapshot.rosterVersion + 1;
  const selfId = normalizeGuid(keyRing.userId);
  const roster = decryptRoster(
    vaultId,
    oldVersion,
    snapshot.rosterVersion,
    snapshot.encryptedRoster,
  );
  const listed = new Map(roster.map((entry) => [normalizeGuid(entry.userId), entry]));

  for (const member of snapshot.members) {
    const id = normalizeGuid(member.userId);
    if (!listed.has(id)) throw new RotationStop('notInRoster', nameOf(member));
    if (member.status !== 'Active' || id === selfId) continue;
    const recipient = recipients.get(id);
    if (
      !recipient ||
      confirmationDecision(roster, id, recipient.fingerprint, recipient.state) !== 'confirm'
    )
      throw new RotationStop('keyChanged', nameOf(member));
  }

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

    const oldVaultKeyOf = (version: number) => ({
      decrypt: (blob: Uint8Array, aad: string) =>
        keyRing.decryptWithVaultKey(vaultId, version, blob, aad),
    });

    const reencryptUnderVault = (blob: string, version: number, oldAad: string, newAad: string) => {
      let plaintext: Uint8Array | undefined;
      try {
        plaintext = oldVaultKeyOf(version).decrypt(fromBase64(blob), oldAad);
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
        oldItemKey = oldVaultKeyOf(item.itemKeyVaultKeyVersion).decrypt(
          fromBase64(item.encryptedItemKey),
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
    const remaining: RosterMember[] = roster
      .filter((entry) => onServer.has(normalizeGuid(entry.userId)))
      .map((entry) =>
        identity.fingerprint && normalizeGuid(entry.userId) === selfId
          ? { ...entry, fingerprint: identity.fingerprint }
          : entry,
      );
    const encryptedRoster = toBase64(
      encryptJson(
        vaultKey,
        { members: remaining },
        aadVaultRoster(vaultId, newVersion, rosterVersion),
      ),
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

import {
  aadFolder,
  aadItem,
  aadItemKey,
  aadVaultMetadata,
  CryptoError,
  decrypt,
  decryptJson,
  fromBase64,
  keyRing,
  normalizeGuid,
  type VaultMetadata,
  wipe,
} from '~/crypto';
import { type ItemPayload, itemPayloadSchema } from '~/features/VaultData';
import type { VaultRotationSnapshotResponse } from '~/store';

type SnapshotItem = VaultRotationSnapshotResponse['items'][number];

export interface DamagedItem {
  id: string;
  title: string | null;
  part: 'content' | 'history';
  deleted: boolean;
}

export interface VaultDamage {
  vaultId: string;
  vaultName: string | null;
  details: boolean;
  items: DamagedItem[];
  folderIds: string[];
}

export function openUnderVaultKey(
  vaultId: string,
  currentVersion: number,
  version: number,
  blob: string,
  aad: string,
): Uint8Array {
  if (version !== currentVersion) throw new CryptoError('Not under the current vault key.');
  return keyRing.decryptWithVaultKey(vaultId, version, fromBase64(blob), aad);
}

export const openItemKey = (vaultId: string, currentVersion: number, item: SnapshotItem) =>
  openUnderVaultKey(
    vaultId,
    currentVersion,
    item.itemKeyVaultKeyVersion,
    item.encryptedItemKey,
    aadItemKey(vaultId, item.id, item.itemKeyVaultKeyVersion),
  );

export function readPayload(itemKey: Uint8Array, item: SnapshotItem): ItemPayload | undefined {
  try {
    return itemPayloadSchema.safeParse(
      decryptJson<unknown>(
        itemKey,
        fromBase64(item.encryptedPayload),
        aadItem(item.id, item.revision),
      ),
    ).data;
  } catch {
    return undefined;
  }
}

function opens(open: () => Uint8Array): boolean {
  try {
    wipe(open());
    return true;
  } catch {
    return false;
  }
}

function damageOf(
  vaultId: string,
  currentVersion: number,
  item: SnapshotItem,
): DamagedItem | undefined {
  const content: DamagedItem = {
    id: item.id,
    title: null,
    part: 'content',
    deleted: !!item.deletedAt,
  };
  let itemKey: Uint8Array;
  try {
    itemKey = openItemKey(vaultId, currentVersion, item);
  } catch {
    return content;
  }
  const versionOpens = ({ revision, encryptedPayload }: SnapshotItem['revisions'][number]) =>
    opens(() => decrypt(itemKey, fromBase64(encryptedPayload), aadItem(item.id, revision)));
  try {
    if (!versionOpens(item)) return content;
    if (item.revisions.every(versionOpens)) return undefined;
    return { ...content, title: readPayload(itemKey, item)?.title ?? null, part: 'history' };
  } finally {
    wipe(itemKey);
  }
}

function readDetails(
  vaultId: string,
  { currentKeyVersion, encryptedMetadata }: VaultRotationSnapshotResponse,
): { opens: boolean; name: string | null } {
  try {
    const { name } = keyRing.decryptJsonWithVaultKey<VaultMetadata>(
      vaultId,
      currentKeyVersion,
      fromBase64(encryptedMetadata),
      aadVaultMetadata(vaultId, currentKeyVersion),
    );
    return { opens: true, name: typeof name === 'string' && name ? name : null };
  } catch {
    return { opens: false, name: null };
  }
}

export function findDamage(
  vaultId: string,
  snapshot: VaultRotationSnapshotResponse,
): VaultDamage | undefined {
  const version = snapshot.currentKeyVersion;
  const details = readDetails(vaultId, snapshot);
  const damage: VaultDamage = {
    vaultId: normalizeGuid(vaultId),
    vaultName: details.name,
    details: !details.opens,
    items: snapshot.items.flatMap((item) => damageOf(vaultId, version, item) ?? []),
    folderIds: snapshot.folders
      .filter(
        ({ id, keyVersion, encryptedName }) =>
          !opens(() =>
            openUnderVaultKey(
              vaultId,
              version,
              keyVersion,
              encryptedName,
              aadFolder(vaultId, id, keyVersion),
            ),
          ),
      )
      .map(({ id }) => id),
  };
  return damage.details || damage.items.length > 0 || damage.folderIds.length > 0
    ? damage
    : undefined;
}

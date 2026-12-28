const DAY_MS = 24 * 60 * 60 * 1000;

export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso));

export const daysLeft = (purgeAt: string, now: number) =>
  Math.max(0, Math.ceil((new Date(purgeAt).getTime() - now) / DAY_MS));

export function retentionDays(
  items: { deletedAt: string; purgeAt: string | null }[],
  fallback: number,
) {
  const item = items.find(({ purgeAt }) => purgeAt);
  return item?.purgeAt
    ? Math.round((new Date(item.purgeAt).getTime() - new Date(item.deletedAt).getTime()) / DAY_MS)
    : fallback;
}

export function deletedByWording(
  deletedByUserId: string | null | undefined,
  currentUserId: string | undefined,
  nameOf: (userId: string) => string | undefined,
):
  | { key: 'trashDeletedByYou' }
  | { key: 'trashDeletedByName'; name: string }
  | { key: 'trashDeleted' } {
  if (!deletedByUserId) return { key: 'trashDeleted' };
  if (currentUserId && deletedByUserId.toLowerCase() === currentUserId.toLowerCase())
    return { key: 'trashDeletedByYou' };
  const name = nameOf(deletedByUserId);
  return name ? { key: 'trashDeletedByName', name } : { key: 'trashDeleted' };
}

const canEmpty = (permission: string) => permission === 'Edit' || permission === 'Manage';

export function emptyTrashPlan(
  items: { vaultId: string }[],
  vaults: { id: string; permission: string }[],
): { vaultIds: string[]; count: number } {
  const allowed = new Set(
    vaults.filter((vault) => canEmpty(vault.permission)).map((vault) => vault.id),
  );
  const affected = items.filter((item) => allowed.has(item.vaultId));
  return { vaultIds: [...new Set(affected.map((item) => item.vaultId))], count: affected.length };
}

export const failedVaults = (results: { vaultId: string; result: string }[]) =>
  results.filter(({ result }) => result !== 'done').map(({ vaultId }) => vaultId);

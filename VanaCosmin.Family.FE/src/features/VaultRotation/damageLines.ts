import type { DamagedItem, VaultDamage } from './damage';

export interface DamageLine {
  id: string;
  what: string;
  fix: string;
  to: string;
  title?: string;
  count?: number;
}

const TRASH = '/items/trash';

const line = (
  id: string,
  what: string,
  to: string,
  values?: Pick<DamageLine, 'title' | 'count'>,
) => ({
  id,
  what,
  fix: `${what}Fix`,
  to,
  ...values,
});

const isWholeItem = ({ part, title }: DamagedItem) => part === 'content' || !title;

function itemLine(item: DamagedItem): DamageLine {
  const { id, deleted } = item;
  if (isWholeItem(item)) return line(id, 'damageItem', `/items/${id}`);
  const title = item.title ?? undefined;
  return deleted
    ? line(id, 'damageTrashedVersion', TRASH, { title })
    : line(id, 'damageVersion', `/items/${id}/history`, { title });
}

export function damageLines({ vaultId, details, items, folderIds }: VaultDamage): DamageLine[] {
  const deletable = items.filter((item) => item.deleted && isWholeItem(item));
  return [
    ...(details ? [line('details', 'damageDetails', `/vaults/${vaultId}`)] : []),
    ...items.filter((item) => !deletable.includes(item)).map(itemLine),
    ...(deletable.length > 0
      ? [line('trash', 'damageTrashedItem', TRASH, { count: deletable.length })]
      : []),
    ...folderIds.map((id) => line(id, 'damageFolder', `/items?vault=${vaultId}&folder=${id}`)),
  ];
}

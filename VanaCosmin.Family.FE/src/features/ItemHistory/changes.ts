import type { ItemPayload } from '~/features/VaultData';

export type Comparable = Pick<
  ItemPayload,
  'type' | 'title' | 'username' | 'password' | 'urls' | 'notes' | 'customFields' | 'totpSecret'
>;

export type ChangeField = keyof Comparable;
export type ChangeKind = 'changed' | 'added' | 'removed';

export interface Change {
  field: ChangeField;
  kind: ChangeKind;
}

const FIELD_ORDER: ChangeField[] = [
  'type',
  'title',
  'username',
  'password',
  'urls',
  'notes',
  'customFields',
  'totpSecret',
];

export function diffPayloads(previous: Comparable, next: Comparable): Change[] {
  const changes: Change[] = [];

  for (const field of FIELD_ORDER) {
    if (JSON.stringify(previous[field]) === JSON.stringify(next[field])) continue;

    if (field === 'urls' || field === 'customFields') {
      const before = previous[field].length;
      const after = next[field].length;
      changes.push({
        field,
        kind: after > before ? 'added' : after < before ? 'removed' : 'changed',
      });
    } else {
      changes.push({ field, kind: 'changed' });
    }
  }
  return changes;
}

export const FIELD_NAME_KEYS: Record<ChangeField, string> = {
  type: 'historyFieldType',
  title: 'historyFieldTitle',
  username: 'historyFieldUsername',
  password: 'historyFieldPassword',
  urls: 'historyFieldUrls',
  notes: 'historyFieldNotes',
  customFields: 'historyFieldCustomFields',
  totpSecret: 'historyFieldTotp',
};

const LIST_KEYS = {
  urls: { added: 'historyUrlAdded', removed: 'historyUrlRemoved' },
  customFields: { added: 'historyCustomFieldAdded', removed: 'historyCustomFieldRemoved' },
} as const;

export function describeChanges(
  changes: Change[],
  translate: (key: string, values?: Record<string, string>) => string,
  joinList: (items: string[]) => string,
): string {
  const changed = changes
    .filter((change) => change.kind === 'changed')
    .map((change) => translate(FIELD_NAME_KEYS[change.field]));

  const parts = [
    ...(changed.length > 0 ? [translate('historyChanged', { fields: joinList(changed) })] : []),
    ...changes.flatMap((change) =>
      (change.field === 'urls' || change.field === 'customFields') && change.kind !== 'changed'
        ? [translate(LIST_KEYS[change.field][change.kind])]
        : [],
    ),
  ];

  const text = parts.join(', ');
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

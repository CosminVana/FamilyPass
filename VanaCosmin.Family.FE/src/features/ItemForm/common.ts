import { z } from 'zod';

export const FORM_ITEM_TYPES = ['login', 'note', 'card'] as const;
export type FormItemType = (typeof FORM_ITEM_TYPES)[number];

export const TYPE_LABELS: Record<FormItemType, string> = {
  login: 'itemTypeLogin',
  note: 'itemTypeNote',
  card: 'itemTypeCard',
};

export interface CustomFieldValues {
  name: string;
  value: string;
  hidden: boolean;
}

export interface ItemFormValues {
  vaultId: string;
  folderId: string;
  type: FormItemType;
  title: string;
  username: string;
  password: string;
  urls: { value: string }[];
  notes: string;
  customFields: CustomFieldValues[];
  totpSecret: string | null;
  favorite: boolean;
}

export interface FormPayload {
  type: FormItemType;
  title: string;
  username: string;
  password: string;
  urls: string[];
  notes: string;
  customFields: CustomFieldValues[];
  totpSecret: string | null;
}

export const itemFormSchema = z
  .object({
    vaultId: z.string().min(1, 'itemVaultRequired'),
    folderId: z.string(),
    favorite: z.boolean(),
    type: z.enum(FORM_ITEM_TYPES),
    title: z
      .string()
      .max(200, 'itemTitleTooLong')
      .refine((value) => value.trim().length > 0, 'itemTitleRequired'),
    username: z.string().max(500, 'itemFieldTooLong'),
    password: z.string().max(1000, 'itemFieldTooLong'),
    urls: z.array(z.object({ value: z.string().max(2048, 'itemFieldTooLong') })).max(20),
    notes: z.string().max(10_000, 'itemNotesTooLong'),
    customFields: z
      .array(
        z.object({
          name: z.string().max(100, 'itemFieldTooLong'),
          value: z.string().max(2000, 'itemFieldTooLong'),
          hidden: z.boolean(),
        }),
      )
      .max(50),
    totpSecret: z.string().nullable(),
  })
  .superRefine((values, context) => {
    values.customFields.forEach((field, index) => {
      if (field.value && !field.name.trim()) {
        context.addIssue({
          code: 'custom',
          path: ['customFields', index, 'name'],
          message: 'itemCustomFieldNameRequired',
        });
      }
    });
  });

export const emptyValues = (
  vaultId: string,
  type: FormItemType = 'login',
  folderId: string | null = null,
  favorite = false,
): ItemFormValues => ({
  vaultId,
  folderId: folderId ?? '',
  favorite,
  type,
  title: '',
  username: '',
  password: '',
  urls: [{ value: '' }],
  notes: '',
  customFields: [],
  totpSecret: null,
});

export const valuesFromPayload = (
  payload: FormPayload,
  vaultId: string,
  folderId: string | null = null,
  favorite = false,
): ItemFormValues => ({
  vaultId,
  folderId: folderId ?? '',
  favorite,
  type: payload.type,
  title: payload.title,
  username: payload.username,
  password: payload.password,
  urls: payload.urls.length > 0 ? payload.urls.map((value) => ({ value })) : [{ value: '' }],
  notes: payload.notes,
  customFields: payload.customFields.map((field) => ({ ...field })),
  totpSecret: payload.totpSecret,
});

export function toPayload(values: ItemFormValues): FormPayload {
  const isLogin = values.type === 'login';
  return {
    type: values.type,
    title: values.title.trim(),
    username: isLogin ? values.username : '',
    password: isLogin ? values.password : '',
    urls: isLogin ? values.urls.map(({ value }) => value.trim()).filter(Boolean) : [],
    notes: values.notes,
    customFields: values.customFields
      .filter((field) => field.value)
      .map((field) => ({ name: field.name.trim(), value: field.value, hidden: field.hidden })),
    totpSecret: values.totpSecret,
  };
}

export const canReplaceFields = (fields: CustomFieldValues[], templates: CustomFieldValues[]) => {
  const templateNames = new Set(templates.map((template) => template.name));
  return fields.every(
    (field) => !field.value && (!field.name.trim() || templateNames.has(field.name)),
  );
};

export const cardFieldTemplates = (labels: {
  holder: string;
  number: string;
  expiry: string;
  code: string;
}): CustomFieldValues[] => [
  { name: labels.holder, value: '', hidden: false },
  { name: labels.number, value: '', hidden: true },
  { name: labels.expiry, value: '', hidden: false },
  { name: labels.code, value: '', hidden: true },
];

export const CONFLICT_FIELDS = [
  'type',
  'title',
  'username',
  'password',
  'urls',
  'notes',
  'customFields',
] as const;
export type ConflictField = (typeof CONFLICT_FIELDS)[number];

export function differingFields(mine: ItemFormValues, theirs: ItemFormValues): ConflictField[] {
  const a = toPayload(mine);
  const b = toPayload(theirs);
  return CONFLICT_FIELDS.filter((field) => JSON.stringify(a[field]) !== JSON.stringify(b[field]));
}

export function mergeValues(
  mine: ItemFormValues,
  theirs: ItemFormValues,
  fromTheirs: ReadonlySet<ConflictField>,
): ItemFormValues {
  const merged: ItemFormValues = { ...mine, totpSecret: theirs.totpSecret };
  if (fromTheirs.has('type')) merged.type = theirs.type;
  if (fromTheirs.has('title')) merged.title = theirs.title;
  if (fromTheirs.has('username')) merged.username = theirs.username;
  if (fromTheirs.has('password')) merged.password = theirs.password;
  if (fromTheirs.has('urls')) merged.urls = theirs.urls;
  if (fromTheirs.has('notes')) merged.notes = theirs.notes;
  if (fromTheirs.has('customFields')) merged.customFields = theirs.customFields;
  return merged;
}

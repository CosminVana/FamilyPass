import type { AccountActivityType, ActivityEntryResponse, FamilyActivityType } from '~/store';

export const ACCOUNT_FILTERS: readonly AccountActivityType[] = ['signIns', 'security', 'sharing'];
export const FAMILY_FILTERS: readonly FamilyActivityType[] = [
  'people',
  'sharing',
  'vaults',
  'items',
];

export type ActivityTone = 'error' | 'warning' | 'success' | 'neutral';

export type ActivityNextStep = { to: string; label: string };

export type ActivityLabels = {
  you: string;
  someone: string;
  aVault: string;
  aFamilyVault: string;
  anItem: string;
  deletedItem: string;
  unnamedVault: string;
};

export type ActivityContext = {
  viewerId?: string;
  vaultName: (vaultId: string) => string | null | undefined;
  itemTitle: (itemId: string) => string | undefined;
  labels: ActivityLabels;
};

export type ActivityDescription = {
  key: string;
  values: Record<string, string>;
  tone: ActivityTone;
  nextStep?: ActivityNextStep;
};

const ERROR_ACTIONS = new Set([
  'SignInFailed',
  'AccountLockedOut',
  'RefreshTokenReuseDetected',
  'AuthKeyFailed',
  'StepUpFailed',
  'FingerprintMismatch',
]);
const WARNING_ACTIONS = new Set([
  'NewDeviceLogin',
  'SessionRevoked',
  'MasterPasswordChanged',
  'AccountKeysRotated',
  'ItemsExported',
  'EmailChanged',
  'VaultMemberRemoved',
  'FamilyMemberRemoved',
  'AccountDeletedByAdministrator',
]);
const SUCCESS_ACTIONS = new Set([
  'SignedIn',
  'EmailConfirmed',
  'UserRegistered',
  'FamilyCreated',
  'VaultCreated',
]);

const same = (a: string | null | undefined, b: string | undefined) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

const text = (details: ActivityEntryResponse['details'], name: string) => {
  const value = details?.[name];
  return typeof value === 'string' ? value : undefined;
};

const number = (details: ActivityEntryResponse['details'], name: string) => {
  const value = details?.[name];
  return typeof value === 'number' ? value : undefined;
};

export function nextStep(entry: ActivityEntryResponse): ActivityNextStep | undefined {
  switch (entry.action) {
    case 'NewDeviceLogin':
    case 'SignInFailed':
    case 'AccountLockedOut':
    case 'RefreshTokenReuseDetected':
    case 'StepUpFailed':
      return { to: '/settings/devices', label: 'activityCheckDevices' };
    case 'AuthKeyFailed':
      return { to: '/unlock/change-login-password', label: 'activityChangeLoginPassword' };
    case 'LoginPasswordChanged':
    case 'LoginPasswordReset':
      return { to: '/settings/master-password', label: 'activityChangeMasterPassword' };
    default:
      return undefined;
  }
}

export function describeEntry(
  entry: ActivityEntryResponse,
  context: ActivityContext,
): ActivityDescription {
  const { labels } = context;
  const actor = same(entry.actorUserId, context.viewerId)
    ? labels.you
    : (entry.actorName ?? labels.someone);
  const subject = same(entry.subjectUserId, context.viewerId)
    ? labels.you
    : (entry.subjectName ?? labels.someone);

  let vault = entry.hidden ? labels.aFamilyVault : labels.aVault;
  if (!entry.hidden && entry.vaultId) {
    const known = context.vaultName(entry.vaultId);
    if (known !== undefined) vault = known ?? labels.unnamedVault;
  }

  let item = labels.anItem;
  if (!entry.hidden && entry.targetType === 'Item' && entry.targetId)
    item = context.itemTitle(entry.targetId) ?? labels.deletedItem;

  const tone: ActivityTone = ERROR_ACTIONS.has(entry.action)
    ? 'error'
    : WARNING_ACTIONS.has(entry.action)
      ? 'warning'
      : SUCCESS_ACTIONS.has(entry.action)
        ? 'success'
        : 'neutral';

  return {
    key: `activity_${entry.action}`,
    values: {
      actor,
      subject,
      vault,
      item,
      device: text(entry.details, 'deviceName') ?? '',
      permission: text(entry.details, 'permission') ?? '',
      role: text(entry.details, 'role') ?? '',
      count: String(number(entry.details, 'itemCount') ?? 0),
    },
    tone,
    nextStep: nextStep(entry),
  };
}

export const dayOf = (timestamp: string) => {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export function groupByDay<T extends Pick<ActivityEntryResponse, 'timestamp'>>(
  entries: readonly T[],
): { day: string; entries: T[] }[] {
  const groups: { day: string; entries: T[] }[] = [];
  for (const entry of entries) {
    const day = dayOf(entry.timestamp);
    const last = groups.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else groups.push({ day, entries: [entry] });
  }
  return groups;
}

export function appendPage(
  current: readonly ActivityEntryResponse[],
  page: readonly ActivityEntryResponse[],
): ActivityEntryResponse[] {
  const seen = new Set(current.map((entry) => entry.id));
  return [...current, ...page.filter((entry) => !seen.has(entry.id))];
}

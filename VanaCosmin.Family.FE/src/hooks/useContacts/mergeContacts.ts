import type { InvitationPlan, KnownVault, PinnedContact, SeenItem } from '~/crypto';

import type {
  Contacts,
  ContactsData,
  InvitationPlans,
  KnownVaults,
  SeenItems,
} from './contactsDocument';

export const MAX_FORGOTTEN = 200;
export const MAX_INVITATION_PLANS = 100;

export const normalizeEmail = (email: string | null | undefined) =>
  email?.trim().toLowerCase() || undefined;

const decidedAt = (pin: PinnedContact) => pin.verifiedAt ?? pin.pinnedAt;

const isDecision = (pin: PinnedContact) => pin.trust !== 'tofu';

function strongerPin(mine: PinnedContact, theirs: PinnedContact): PinnedContact {
  if (isDecision(mine) !== isDecision(theirs)) return isDecision(mine) ? mine : theirs;
  return isDecision(mine) && decidedAt(theirs) > decidedAt(mine) ? theirs : mine;
}

function keepsEmail(owner: PinnedContact, other: PinnedContact) {
  if (isDecision(owner) || isDecision(other)) return strongerPin(owner, other) === owner;
  return owner.pinnedAt <= other.pinnedAt;
}

export function settleEmails(contacts: ReadonlyMap<string, PinnedContact>) {
  const settled = new Map(contacts);
  const owners = new Map<string, string>();
  const release = (userId: string) => {
    const { email, ...pin } = settled.get(userId)!;
    settled.set(userId, { ...pin, formerEmail: email });
  };
  for (const [userId, pin] of contacts) {
    const email = normalizeEmail(pin.email);
    if (!email || pin.trust === 'rejected') continue;
    const owner = owners.get(email);
    if (owner && keepsEmail(settled.get(owner)!, pin)) {
      release(userId);
      continue;
    }
    if (owner) release(owner);
    owners.set(email, userId);
  }
  return settled;
}

export function latestForgotten(...lists: ReadonlyMap<string, string>[]): Map<string, string> {
  const latest = new Map<string, string>();
  for (const [userId, at] of lists.flatMap((list) => [...list]))
    if (at > (latest.get(userId) ?? '')) latest.set(userId, at);
  return new Map([...latest].sort((a, b) => a[1].localeCompare(b[1])).slice(-MAX_FORGOTTEN));
}

export function latestPlans(...lists: InvitationPlans[]): Map<string, InvitationPlan> {
  const latest = new Map<string, InvitationPlan>();
  for (const [id, plan] of lists.flatMap((list) => [...list]))
    if (plan.savedAt > (latest.get(id)?.savedAt ?? '')) latest.set(id, plan);
  return new Map(
    [...latest]
      .sort((a, b) => a[1].savedAt.localeCompare(b[1].savedAt))
      .slice(-MAX_INVITATION_PLANS),
  );
}

function mergePins(mine: ContactsData, theirs: ContactsData, forgotten: Map<string, string>) {
  const merged = new Map(theirs.contacts);
  for (const [userId, pin] of mine.contacts) {
    const other = merged.get(userId);
    merged.set(userId, other ? strongerPin(pin, other) : pin);
  }
  for (const [userId, at] of forgotten) {
    const pin = merged.get(userId);
    if (pin && decidedAt(pin) <= at) merged.delete(userId);
  }
  return settleEmails(merged);
}

const replaces = (theirs: KnownVault, mine: KnownVault) =>
  theirs.keyVersion > mine.keyVersion ||
  (theirs.keyVersion === mine.keyVersion &&
    (theirs.keyHash !== mine.keyHash || theirs.rosterVersion > mine.rosterVersion));

function mergeVaults(mine: KnownVaults, theirs: KnownVaults) {
  const merged = new Map(theirs);
  for (const [id, vault] of mine) {
    const other = merged.get(id);
    if (!other || !replaces(other, vault)) merged.set(id, vault);
  }
  return merged;
}

const isLater = (mine: SeenItem, theirs: SeenItem) =>
  ((mine.accepted ?? 0) - (theirs.accepted ?? 0) || mine.revision - theirs.revision) > 0;

function mergeItems(mine: SeenItems, theirs: SeenItems) {
  const merged = new Map(theirs);
  for (const [id, item] of mine) {
    const other = merged.get(id);
    if (!other || isLater(item, other)) merged.set(id, item);
  }
  return merged;
}

const sorted = <T>(map: ReadonlyMap<string, T>) => [...map].sort(([a], [b]) => a.localeCompare(b));

const content = (value: unknown): unknown =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, content(entry)])
    : value;

const sameEntries = <T>(a: ReadonlyMap<string, T>, b: ReadonlyMap<string, T>) =>
  JSON.stringify(sorted(a).map(([key, value]) => [key, content(value)])) ===
  JSON.stringify(sorted(b).map(([key, value]) => [key, content(value)]));

export function mergeContacts(mine: ContactsData, theirs: ContactsData) {
  const forgotten = latestForgotten(mine.forgotten, theirs.forgotten);
  const contacts: Contacts = mergePins(mine, theirs, forgotten);
  const vaults = mergeVaults(mine.vaults, theirs.vaults);
  const items = mergeItems(mine.items, theirs.items);
  const plans = latestPlans(mine.plans, theirs.plans);
  const version = Math.max(mine.version, theirs.version);
  return {
    data: { contacts, vaults, items, forgotten, plans, version },
    addsToTheirs:
      !sameEntries(contacts, theirs.contacts) ||
      !sameEntries(vaults, theirs.vaults) ||
      !sameEntries(items, theirs.items) ||
      !sameEntries(plans, theirs.plans),
  };
}

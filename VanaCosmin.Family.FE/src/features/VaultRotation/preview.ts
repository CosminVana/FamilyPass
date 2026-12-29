import { keyRing, normalizeGuid } from '~/crypto';
import { type Contacts, ContactsError, loadContacts, lookupPerson } from '~/hooks/useContacts';
import {
  classifyMemberError,
  type MemberActionResult,
  type RosterTarget,
} from '~/hooks/useVaultMembers';
import { peopleLosingAccess } from '~/hooks/useVaultSummaries';
import { api, type ThunkResult, type VaultMemberResponse } from '~/store';

import { memberListStop, type RotationStopReason } from './rotation';

export interface PreviewPerson {
  userId: string;
  name: string | null;
  isSelf: boolean;
}

export interface RemovalPreview {
  receiving: PreviewPerson[];
  waiting: PreviewPerson[];
  losing: PreviewPerson[];
}

export type PreviewOutcome =
  | { result: 'ready'; preview: RemovalPreview }
  | { result: 'stopped'; reason: RotationStopReason; name: string }
  | { result: Exclude<MemberActionResult, 'done'> };

export function personLabel(displayName: string | null, email: string | null): string | null {
  const name = displayName?.trim();
  if (!name || name === email) return email || null;
  return email ? `${name} (${email})` : name;
}

const describeMember = (member: VaultMemberResponse): PreviewPerson => {
  const userId = normalizeGuid(member.userId);
  return {
    userId,
    name: personLabel(member.displayName, member.email),
    isSelf: userId === normalizeGuid(keyRing.userId),
  };
};

const describeFormerMember =
  (userId: string, contacts: Contacts): ThunkResult<Promise<PreviewPerson>> =>
  async (dispatch) => {
    const pin = contacts.get(userId);
    const pinnedEmail = pin?.email ?? pin?.formerEmail ?? null;
    try {
      const resolution = await dispatch(lookupPerson({ userId }));
      if (resolution.status === 'found') {
        const { displayName, email } = resolution.person;
        return { userId, name: personLabel(displayName, pinnedEmail ?? email), isSelf: false };
      }
    } catch {}
    return { userId, name: pinnedEmail, isSelf: false };
  };

export const previewRemoval =
  (vault: RosterTarget): ThunkResult<Promise<PreviewOutcome>> =>
  async (dispatch) => {
    try {
      const members = await dispatch(
        api.endpoints.vaultMembers.initiate(vault.id, { subscribe: false, forceRefetch: true }),
      ).unwrap();
      const stop = memberListStop({ members: vault.roster, removed: vault.removed }, members);
      if (stop) return { result: 'stopped', reason: stop.reason, name: stop.personName };

      const contacts = await dispatch(loadContacts());
      const losing: PreviewPerson[] = [];
      for (const userId of peopleLosingAccess(vault, members, new Date()))
        losing.push(await dispatch(describeFormerMember(userId, contacts)));
      return {
        result: 'ready',
        preview: {
          receiving: members.filter((member) => member.status === 'Active').map(describeMember),
          waiting: members.filter((member) => member.status !== 'Active').map(describeMember),
          losing,
        },
      };
    } catch (error) {
      if (error instanceof ContactsError)
        return { result: 'stopped', reason: 'contactsUnavailable', name: '' };
      return { result: classifyMemberError(error) };
    }
  };

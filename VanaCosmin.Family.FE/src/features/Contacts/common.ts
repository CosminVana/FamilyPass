import type { ResolvedPerson } from '~/hooks/useContacts';
import { formatDateToEULocale } from '~/localization';

export { contactStatusOf } from '~/components/ContactStatusChip';

export const personName = (
  person: Pick<ResolvedPerson, 'displayName' | 'email'>,
  fallback: string,
) => person.displayName?.trim() || person.email || fallback;

export const formatPinDate = (iso: string | undefined) => {
  if (!iso || Number.isNaN(new Date(iso).getTime())) return undefined;
  return formatDateToEULocale(iso, { day: 'numeric', month: 'short', year: 'numeric' });
};

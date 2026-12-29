import { z } from 'zod';

import { isCompared, type PersonResolution, type ResolvedPerson } from '~/hooks/useContacts';
import type { VaultActionResult, VaultDetails } from '~/hooks/useVaultActions';
import { VAULT_ICONS, type VaultIcon } from '~/hooks/useVaultSummaries';
import type { Hue } from '~/theme';

export const MAX_VAULT_NAME_LENGTH = 100;

export const VAULT_COLOURS: { hue: Hue; label: string }[] = [
  { hue: 'deep', label: 'colourDarkBlue' },
  { hue: 'rose', label: 'colourRose' },
  { hue: 'ember', label: 'colourOrange' },
  { hue: 'slate', label: 'colourGrey' },
  { hue: 'teal', label: 'colourTeal' },
  { hue: 'green', label: 'colourGreen' },
  { hue: 'gold', label: 'colourYellow' },
  { hue: 'plum', label: 'colourPurple' },
  { hue: 'sky', label: 'colourBlue' },
];

export const VAULT_ICON_LABELS: Record<VaultIcon, string> = {
  people: 'vaultIconPeople',
  tv: 'vaultIconTv',
  car: 'vaultIconCar',
  home: 'vaultIconHome',
  work: 'vaultIconWork',
  card: 'vaultIconCard',
  school: 'vaultIconSchool',
  lock: 'vaultIconLock',
};

export const vaultFormSchema = z.object({
  name: z
    .string()
    .max(MAX_VAULT_NAME_LENGTH, 'vaultNameTooLong')
    .refine((value) => value.trim().length > 0, 'vaultNameRequired'),
  hue: z.enum(VAULT_COLOURS.map((colour) => colour.hue) as [Hue, ...Hue[]]),
  icon: z.enum(VAULT_ICONS),
});

export type VaultFormValues = z.infer<typeof vaultFormSchema>;

export const toDetails = (values: VaultFormValues): VaultDetails => ({
  name: values.name.trim(),
  hue: values.hue,
  icon: values.icon,
});

export const FAILURE_TEXT: Record<Exclude<VaultActionResult, 'done'>, string> = {
  locked: 'vaultActionLocked',
  forbidden: 'vaultActionForbidden',
  conflict: 'vaultActionConflict',
  failed: 'vaultActionFailed',
};

export type PeoplePickProblem =
  | 'notFound'
  | 'badKeys'
  | 'failed'
  | 'self'
  | 'duplicate'
  | 'notCompared'
  | 'keyChanged'
  | 'rejected';

export function peoplePickProblem(
  result: PersonResolution,
  picked: readonly Pick<ResolvedPerson, 'userId'>[],
): PeoplePickProblem | undefined {
  if (result.status !== 'found') return 'notFound';
  const person = result.person;
  if (person.isSelf) return 'self';
  if (picked.some((other) => other.userId === person.userId)) return 'duplicate';
  if (isCompared(person.state)) return undefined;
  if (person.state === 'rejected') return 'rejected';
  return person.state === 'changed' ? 'keyChanged' : 'notCompared';
}

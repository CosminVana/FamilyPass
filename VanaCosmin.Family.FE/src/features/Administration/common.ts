import {
  isTooManyRequests,
  type NewFamilyOwner,
  type PersonResponse,
  type UserAccount,
  type UserDeletionPreviewResponse,
  type VaultInUseResponse,
} from '~/store/api';

const GLOBAL_ADMINISTRATOR = 'GlobalAdministrator';

export const isGlobalAdministrator = (account: Pick<UserAccount, 'roles'> | undefined) =>
  !!account?.roles.includes(GLOBAL_ADMINISTRATOR);

export const personLabel = ({ name, email }: Pick<PersonResponse, 'name' | 'email'>) =>
  name && email ? `${name} (${email})` : (name ?? email ?? '');

export type TextLine = { key: string; values: Record<string, string | number> };

export function deletionEffects(preview: UserDeletionPreviewResponse): TextLine[] {
  const lines: TextLine[] = [];
  if (preview.deletesPersonalVault) lines.push({ key: 'adminDeletePersonalVault', values: {} });
  if (preview.deletedVaultCount > 0)
    lines.push({ key: 'adminDeleteVaults', values: { count: preview.deletedVaultCount } });
  if (preview.deletedFamilies.length > 0)
    lines.push({
      key: 'adminDeleteFamilies',
      values: { count: preview.deletedFamilies.length, names: preview.deletedFamilies.join(', ') },
    });
  if (preview.leftVaultCount > 0)
    lines.push({ key: 'adminLeaveVaults', values: { count: preview.leftVaultCount } });
  if (preview.leftFamilies.length > 0)
    lines.push({
      key: 'adminLeaveFamilies',
      values: { count: preview.leftFamilies.length, names: preview.leftFamilies.join(', ') },
    });
  lines.push({ key: 'adminDeleteAccountData', values: {} });
  return lines;
}

export const vaultInUseText = (vault: VaultInUseResponse): TextLine => {
  const people = vault.people.map(personLabel).join(', ');
  return vault.familyName
    ? { key: 'adminFamilyVaultInUse', values: { family: vault.familyName, people } }
    : { key: 'adminSharedVaultInUse', values: { people } };
};

export type ChosenOwners = Readonly<Record<string, string>>;

export function newFamilyOwners(
  preview: UserDeletionPreviewResponse,
  chosen: ChosenOwners,
): NewFamilyOwner[] | undefined {
  const owners = preview.handOvers.map(({ familyId, candidates }) => ({
    familyId,
    newOwnerId: candidates.find((person) => person.userId === chosen[familyId])?.userId,
  }));
  return owners.every((owner): owner is NewFamilyOwner => !!owner.newOwnerId) ? owners : undefined;
}

export type DeletionState = 'ownAccount' | 'inUse' | 'incomplete' | 'ready';

export function deletionState(input: {
  preview: UserDeletionPreviewResponse;
  ownId: string | undefined;
  chosen: ChosenOwners;
  identityChecked: boolean;
}): DeletionState {
  const { preview, ownId, chosen, identityChecked } = input;
  if (!ownId || preview.userId.toLowerCase() === ownId.toLowerCase()) return 'ownAccount';
  if (preview.vaultsInUse.length > 0) return 'inUse';
  return identityChecked && newFamilyOwners(preview, chosen) ? 'ready' : 'incomplete';
}

const statusOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;

export type LookupProblem = 'invalid' | 'notFound' | 'tooMany' | 'failed';

export function lookupProblem(error: unknown): LookupProblem {
  if (isTooManyRequests(error)) return 'tooMany';
  if (statusOf(error) === 400) return 'invalid';
  if (statusOf(error) === 404) return 'notFound';
  return 'failed';
}

export type DeletionOutcome = 'done' | 'cancelled' | 'changed' | 'failed';

export const deletionFailure = (error: unknown): DeletionOutcome =>
  statusOf(error) === 409 || statusOf(error) === 404 ? 'changed' : 'failed';

export type PersonalVaultState = 'ok' | 'unreadable' | 'missing';

export function personalVaultState(
  vaults: { id: string; type: string; ownerUserId?: string | null }[],
  userId: string,
  openedVaultIds: string[],
): PersonalVaultState {
  const personal = vaults.find(
    (vault) =>
      vault.type === 'Personal' && vault.ownerUserId?.toLowerCase() === userId.toLowerCase(),
  );
  if (!personal) return 'missing';
  return openedVaultIds.includes(personal.id) ? 'ok' : 'unreadable';
}

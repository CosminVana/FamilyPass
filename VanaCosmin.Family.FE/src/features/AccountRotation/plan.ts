import type { VaultResponse } from '~/store/api';

export interface RotationPlan {
  managed: VaultResponse[];
  others: VaultResponse[];
}

export function planAccountRotation(
  vaults: VaultResponse[],
  now: number = Date.now(),
): RotationPlan {
  const held = vaults.filter(
    ({ membership }) =>
      membership.status === 'Active' &&
      (!membership.expiresAt || new Date(membership.expiresAt).getTime() > now),
  );
  return {
    managed: held.filter((vault) => vault.membership.permission === 'Manage'),
    others: held.filter((vault) => vault.membership.permission !== 'Manage'),
  };
}

let rotatedNotice = false;

export const noteAccountRotated = () => {
  rotatedNotice = true;
};

export const takeAccountRotatedNotice = (): boolean => {
  const notice = rotatedNotice;
  rotatedNotice = false;
  return notice;
};

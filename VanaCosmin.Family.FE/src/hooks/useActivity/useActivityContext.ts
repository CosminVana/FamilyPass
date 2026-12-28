import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { keyRing } from '~/crypto';
import { useAllDecryptedItems } from '~/features/VaultData';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';

import type { ActivityContext } from './common';

export function useActivityContext(): ActivityContext {
  const { t } = useTranslation();
  const unlocked = useKeyRingUnlocked();
  const { vaults } = useVaultSummaries();
  const active = useAllDecryptedItems();
  const trashed = useAllDecryptedItems({ deleted: true });

  return useMemo(() => {
    const vaultNames = new Map(vaults.map((vault) => [vault.id.toLowerCase(), vault.name]));
    const titles = new Map<string, string>();
    for (const item of [...active.items, ...trashed.items])
      if (item.status === 'ok') titles.set(item.id.toLowerCase(), item.payload.title);
    return {
      viewerId: unlocked ? keyRing.userId : undefined,
      vaultName: (vaultId) => vaultNames.get(vaultId.toLowerCase()),
      itemTitle: (itemId) => titles.get(itemId.toLowerCase()),
      labels: {
        you: t('activityYou'),
        someone: t('activitySomeone'),
        aVault: t('activityAVault'),
        aFamilyVault: t('activityAFamilyVault'),
        anItem: t('activityAnItem'),
        deletedItem: t('activityDeletedItem'),
        unnamedVault: t('vaultUnnamed'),
      },
    };
  }, [t, unlocked, vaults, active.items, trashed.items]);
}

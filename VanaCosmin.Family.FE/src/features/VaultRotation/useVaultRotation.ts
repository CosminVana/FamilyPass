import { useCallback, useState } from 'react';

import { useAppDispatch } from '~/store';

import { rotateVault, type RotationOutcome } from './rotateVault';

export function useVaultRotation() {
  const dispatch = useAppDispatch();
  const [progress, setProgress] = useState<{ itemCount: number | null } | null>(null);

  const rotate = useCallback(
    async (vaultId: string): Promise<RotationOutcome> => {
      setProgress({ itemCount: null });
      try {
        return await dispatch(rotateVault(vaultId, (itemCount) => setProgress({ itemCount })));
      } finally {
        setProgress(null);
      }
    },
    [dispatch],
  );

  return { rotate, progress };
}

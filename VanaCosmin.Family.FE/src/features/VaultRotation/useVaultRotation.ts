import { useCallback, useState } from 'react';

import { useAppDispatch } from '~/store';

import { rotateVault, type RotationOutcome } from './rotateVault';
import type { RotationLimits } from './rotation';

export function useVaultRotation() {
  const dispatch = useAppDispatch();
  const [progress, setProgress] = useState<{ itemCount: number | null } | null>(null);

  const rotate = useCallback(
    async (vaultId: string, limits?: RotationLimits): Promise<RotationOutcome> => {
      setProgress({ itemCount: null });
      try {
        return await dispatch(
          rotateVault(vaultId, limits, (itemCount) => setProgress({ itemCount })),
        );
      } finally {
        setProgress(null);
      }
    },
    [dispatch],
  );

  return { rotate, progress };
}

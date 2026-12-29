import { useCallback, useState } from 'react';

import { useAppDispatch } from '~/store';

import type { RotationOutcome } from './rotateVault';
import type { RotationLimits } from './rotation';
import { type AskAboutPerson, rotateWithQuestions } from './rotationQuestion';
import { useRotationQuestion } from './useRotationQuestion';

export function useVaultRotation() {
  const dispatch = useAppDispatch();
  const [progress, setProgress] = useState<{ itemCount: number | null } | null>(null);
  const { ask, question } = useRotationQuestion();

  const rotate = useCallback(
    async (vaultId: string, limits?: RotationLimits): Promise<RotationOutcome> => {
      const pauseAndAsk: AskAboutPerson = async (about) => {
        setProgress(null);
        const answer = await ask(about);
        if (answer !== 'cancel') setProgress({ itemCount: null });
        return answer;
      };
      setProgress({ itemCount: null });
      try {
        return await dispatch(
          rotateWithQuestions(vaultId, pauseAndAsk, limits, (itemCount) =>
            setProgress({ itemCount }),
          ),
        );
      } finally {
        setProgress(null);
      }
    },
    [dispatch, ask],
  );

  return { rotate, progress, question };
}

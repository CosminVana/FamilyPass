import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import { useStepUp } from '~/hooks/useStepUp';
import { useVaultActions } from '~/hooks/useVaultActions';
import { deletionBlockers, endSession, useAppDispatch, useDeleteAccountMutation } from '~/store';

export type DeleteAccountResult = 'done' | 'cancelled' | 'blocked' | 'locked' | 'failed';

export const ACCOUNT_DELETED_STATE = { accountDeleted: true } as const;

export function useDeleteAccount() {
  const { requireStepUp } = useStepUp();
  const { remove } = useVaultActions();
  const finish = useFinish();

  return useCallback(
    async (personalVaultId: string | null): Promise<DeleteAccountResult> => {
      if (!(await requireStepUp())) return 'cancelled';

      if (personalVaultId) {
        const removed = await remove(personalVaultId);
        if (removed === 'locked') return 'locked';
        if (removed !== 'done' && removed !== 'forbidden') return 'failed';
      }

      return finish();
    },
    [requireStepUp, remove, finish],
  );
}

function useFinish() {
  const [deleteAccount] = useDeleteAccountMutation();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  return useCallback(async (): Promise<'done' | 'blocked' | 'failed'> => {
    try {
      await deleteAccount().unwrap();
    } catch (error) {
      return deletionBlockers(error) ? 'blocked' : 'failed';
    }

    dispatch(endSession());
    void navigate('/login', { replace: true, state: ACCOUNT_DELETED_STATE });
    return 'done';
  }, [deleteAccount, dispatch, navigate]);
}

export function useFinishAccountDeletion() {
  const { requireStepUp } = useStepUp();
  const finish = useFinish();

  return useCallback(async (): Promise<DeleteAccountResult> => {
    if (!(await requireStepUp())) return 'cancelled';
    return finish();
  }, [requireStepUp, finish]);
}

import { useCallback } from 'react';

import { useStepUp } from '~/hooks/useStepUp';
import { type DeleteUserInput, useDeleteUserMutation } from '~/store';

import { deletionFailure, type DeletionOutcome } from './common';

export function useDeleteUser() {
  const { requireStepUp } = useStepUp();
  const [deleteUser] = useDeleteUserMutation();

  return useCallback(
    async (input: DeleteUserInput): Promise<DeletionOutcome> => {
      if (!(await requireStepUp())) return 'cancelled';
      try {
        await deleteUser(input).unwrap();
        return 'done';
      } catch (error) {
        return deletionFailure(error);
      }
    },
    [requireStepUp, deleteUser],
  );
}

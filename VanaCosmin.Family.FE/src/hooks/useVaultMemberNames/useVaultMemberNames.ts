import { useCallback } from 'react';

import { useVaultMembersQuery } from '~/store';

export function useVaultMemberNames(vaultId: string | undefined, { skip = false } = {}) {
  const { data } = useVaultMembersQuery(vaultId ?? '', { skip: skip || !vaultId });

  const nameOf = useCallback(
    (userId: string): string | undefined => {
      const member = data?.find((m) => m.userId.toLowerCase() === userId.toLowerCase());
      if (!member) return undefined;
      return member.displayName?.trim() || member.email || undefined;
    },
    [data],
  );

  return { nameOf };
}

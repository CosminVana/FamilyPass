import type { DecryptedRevision, ItemPayload, VaultItem } from '~/features/VaultData';

export interface Version {
  revision: number;
  at: string;
  by: string;
  isCurrent: boolean;
  payload?: ItemPayload;
}

export function buildVersions(current: VaultItem, revisions: DecryptedRevision[]): Version[] {
  const earlier = [...revisions]
    .sort((a, b) => b.revision - a.revision)
    .map(
      (version): Version => ({
        revision: version.revision,
        at: version.createdAt,
        by: version.createdByUserId,
        isCurrent: false,
        payload: version.status === 'ok' ? version.payload : undefined,
      }),
    );

  return [
    {
      revision: current.revision,
      at: current.updatedAt,
      by: current.updatedByUserId,
      isCurrent: true,
      payload: current.payload,
    },
    ...earlier,
  ];
}

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );

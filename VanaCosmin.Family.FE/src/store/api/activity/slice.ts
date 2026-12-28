import type { ApiEndpointBuilder } from '../builder';

export type AccountActivityType = 'signIns' | 'security' | 'sharing';
export type FamilyActivityType = 'people' | 'sharing' | 'vaults' | 'items';

export type ActivityEntryResponse = {
  id: string;
  action: string;
  category: string;
  timestamp: string;
  actorUserId: string | null;
  actorName: string | null;
  targetType: string;
  targetId: string | null;
  vaultId: string | null;
  subjectUserId: string | null;
  subjectName: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  hidden: boolean;
};

export type ActivityPageResponse = { entries: ActivityEntryResponse[]; nextBefore: string | null };

const params = (type?: string, before?: string) => {
  const query = new URLSearchParams();
  if (type) query.set('type', type);
  if (before) query.set('before', before);
  const text = query.toString();
  return text ? `?${text}` : '';
};

export const endpoints = (builder: ApiEndpointBuilder) => ({
  accountActivity: builder.query<
    ActivityPageResponse,
    { type?: AccountActivityType; before?: string }
  >({
    query: ({ type, before }) => ({
      url: `/account/activity${params(type, before)}`,
      method: 'GET',
    }),
    keepUnusedDataFor: 0,
  }),
  familyActivity: builder.query<
    ActivityPageResponse,
    { familyId: string; type?: FamilyActivityType; before?: string }
  >({
    query: ({ familyId, type, before }) => ({
      url: `/families/${familyId}/activity${params(type, before)}`,
      method: 'GET',
    }),
    keepUnusedDataFor: 0,
  }),
});

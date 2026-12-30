import { useSyncExternalStore } from 'react';

import { type LinkPath, type LinkValues, linkValuesOf, onLinkChange } from '~/security/linkValues';

export const useLinkValues = (path: LinkPath): LinkValues =>
  useSyncExternalStore(onLinkChange, () => linkValuesOf(path));

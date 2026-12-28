import { useMemo } from 'react';

import { requireStepUp } from '~/store';

export const useStepUp = () => useMemo(() => ({ requireStepUp }), []);

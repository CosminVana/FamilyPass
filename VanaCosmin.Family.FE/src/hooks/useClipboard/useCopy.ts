import { useState } from 'react';

import { usePreferences } from '~/hooks/usePreferences';

import { copySecret } from './clipboard';

export interface CopyState {
  copy: (value: string) => Promise<void>;
  result: 'copied' | 'failed' | undefined;
  clearSeconds: number;
  dismiss: () => void;
}

export function useCopy(): CopyState {
  const { clipboardClearSeconds } = usePreferences();
  const [result, setResult] = useState<CopyState['result']>();

  return {
    copy: async (value) => {
      setResult((await copySecret(value, clipboardClearSeconds)) ? 'copied' : 'failed');
    },
    result,
    clearSeconds: clipboardClearSeconds,
    dismiss: () => setResult(undefined),
  };
}

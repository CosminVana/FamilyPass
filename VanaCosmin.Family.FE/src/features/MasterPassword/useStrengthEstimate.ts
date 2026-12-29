import { useEffect, useState } from 'react';

import { estimateMasterPassword, type MasterPasswordEstimate } from '~/security/passwordStrength';

type Estimate = MasterPasswordEstimate & { for: string };

export function useStrengthEstimate(password: string, known: string[]) {
  const [estimate, setEstimate] = useState<Estimate>();
  const [failed, setFailed] = useState(false);
  const knownKey = known.filter(Boolean).join('\u0000');

  useEffect(() => {
    if (!password) return;
    let active = true;
    estimateMasterPassword(password, knownKey ? knownKey.split('\u0000') : [])
      .then((result) => {
        if (active) setEstimate({ ...result, for: password });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [password, knownKey]);

  const current = estimate?.for === password ? estimate : undefined;
  return {
    score: current?.score,
    crackTime: current?.crackTime,
    reasons: current?.reasons,
    failed,
  };
}

import { useCallback, useState } from 'react';

import type { RotationQuestion } from './rotation';
import type { AskAboutPerson, RotationAnswer } from './rotationQuestion';

export interface OpenQuestion {
  question: RotationQuestion;
  onAnswer: (answer: RotationAnswer) => void;
}

export function useRotationQuestion() {
  const [open, setOpen] = useState<OpenQuestion | null>(null);

  const ask = useCallback<AskAboutPerson>(
    (question) =>
      new Promise((resolve) =>
        setOpen({
          question,
          onAnswer: (answer) => {
            setOpen(null);
            resolve(answer);
          },
        }),
      ),
    [],
  );

  return { ask, question: open };
}

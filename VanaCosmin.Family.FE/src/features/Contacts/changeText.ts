import type { PersonChange } from '~/hooks/useContacts';

interface ChangeText {
  title: string;
  explanation: string;
  advice: string;
  compare: string;
  compareDated: string;
}

const CHANGE_TEXT: Record<PersonChange, ChangeText> = {
  keys: {
    title: 'keyChangedTitle',
    explanation: 'keyChangedExplanation',
    advice: 'keyChangedAdvice',
    compare: 'verifyKeyChanged',
    compareDated: 'verifyKeyChangedDated',
  },
  account: {
    title: 'accountChangedTitle',
    explanation: 'accountChangedExplanation',
    advice: 'accountChangedAdvice',
    compare: 'verifyAccountChanged',
    compareDated: 'verifyAccountChanged',
  },
  email: {
    title: 'emailChangedTitle',
    explanation: 'emailChangedExplanation',
    advice: 'emailChangedAdvice',
    compare: 'verifyEmailChanged',
    compareDated: 'verifyEmailChanged',
  },
};

export const changeText = (change: PersonChange = 'keys') => CHANGE_TEXT[change];

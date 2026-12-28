const DIGIT = /\p{Nd}/u;
const LETTER_OR_SPACE = /[\p{L}\s]/u;

export const charKind = (char: string): 'digit' | 'symbol' | 'letter' =>
  DIGIT.test(char) ? 'digit' : LETTER_OR_SPACE.test(char) ? 'letter' : 'symbol';

import { randomUniform } from './random';

export const PASSWORD_LENGTH_MIN = 8;
export const PASSWORD_LENGTH_MAX = 128;
export const PASSPHRASE_WORDS_MIN = 3;
export const PASSPHRASE_WORDS_MAX = 12;

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*-_=+?';
const AMBIGUOUS = new Set('Il1O0');

export interface PasswordOptions {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean;
}

export interface PassphraseOptions {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
};

export const DEFAULT_PASSPHRASE_OPTIONS: PassphraseOptions = {
  words: 5,
  separator: '-',
  capitalize: true,
  includeNumber: true,
};

export function passwordClasses(options: PasswordOptions): string[][] {
  const enabled = [
    options.upper && UPPER,
    options.lower && LOWER,
    options.digits && DIGITS,
    options.symbols && SYMBOLS,
  ].filter((set): set is string => !!set);
  return enabled.map((set) =>
    Array.from(set).filter((char) => !options.avoidAmbiguous || !AMBIGUOUS.has(char)),
  );
}

const pick = <T>(items: readonly T[]): T => items[randomUniform(items.length)];

function shuffle<T>(items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index--) {
    const other = randomUniform(index + 1);
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

export function generatePassword(options: PasswordOptions): string {
  const classes = passwordClasses(options);
  if (classes.length === 0) throw new RangeError('Enable at least one character class.');
  if (
    !Number.isInteger(options.length) ||
    options.length < Math.max(PASSWORD_LENGTH_MIN, classes.length) ||
    options.length > PASSWORD_LENGTH_MAX
  ) {
    throw new RangeError(
      `Password length must be between ${PASSWORD_LENGTH_MIN} and ${PASSWORD_LENGTH_MAX}.`,
    );
  }

  const pool = classes.flat();
  const characters = [
    ...classes.map(pick),
    ...Array.from({ length: options.length - classes.length }, () => pick(pool)),
  ];
  return shuffle(characters).join('');
}

export function generatePassphrase(
  options: PassphraseOptions,
  wordlist: readonly string[],
): string {
  if (
    !Number.isInteger(options.words) ||
    options.words < PASSPHRASE_WORDS_MIN ||
    options.words > PASSPHRASE_WORDS_MAX
  ) {
    throw new RangeError(
      `A passphrase needs ${PASSPHRASE_WORDS_MIN} to ${PASSPHRASE_WORDS_MAX} words.`,
    );
  }
  if (wordlist.length < 2) throw new RangeError('The wordlist is empty.');

  const words = Array.from({ length: options.words }, () => {
    const word = pick(wordlist);
    return options.capitalize ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
  if (options.includeNumber) {
    const index = randomUniform(words.length);
    words[index] += pick(Array.from(DIGITS));
  }
  return words.join(options.separator);
}

export function passwordEntropyBits(options: PasswordOptions): number {
  const pool = passwordClasses(options).flat().length;
  return pool === 0 ? 0 : options.length * Math.log2(pool);
}

export function passphraseEntropyBits(options: PassphraseOptions, wordlistSize: number): number {
  const words = options.words * Math.log2(wordlistSize);
  return options.includeNumber
    ? words + Math.log2(options.words) + Math.log2(DIGITS.length)
    : words;
}

let wordlistPromise: Promise<string[]> | undefined;

export function loadWordlist(): Promise<string[]> {
  wordlistPromise ??= import('./wordlist/eff-large.txt?raw')
    .then((module) => module.default.split(/\r?\n/).filter(Boolean))
    .catch((error: unknown) => {
      wordlistPromise = undefined;
      throw error;
    });
  return wordlistPromise;
}

import type { StrengthLevel } from '~/components/StrengthMeter';

export const MIN_MASTER_PASSWORD_SCORE = 3;

export const MASTER_PASSWORD_GUESSES_LOG10 = { fair: 8, good: 13, strong: 16 } as const;

export type WeaknessReason =
  | 'personal'
  | 'common'
  | 'name'
  | 'date'
  | 'keyboard'
  | 'sequence'
  | 'repeat';

export interface StrengthEstimate {
  score: number;
  crackTime: string;
}

export interface MasterPasswordEstimate extends StrengthEstimate {
  guessesLog10: number;
  reasons: WeaknessReason[];
}

interface MatchedPart {
  pattern: string;
  dictionaryName?: string;
}

interface Check extends StrengthEstimate {
  guessesLog10: number;
  sequence: MatchedPart[];
}

type Estimator = (password: string, userInputs: string[]) => Check;

let estimatorPromise: Promise<Estimator> | undefined;

export const withoutDiacritics = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '');

const plainWords = (dictionary: Record<string, string[]>) =>
  Object.fromEntries(
    Object.entries(dictionary).map(([name, words]) => [
      name,
      [...new Set(words.map(withoutDiacritics))],
    ]),
  );

function loadEstimator(): Promise<Estimator> {
  estimatorPromise ??= Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
    import('@zxcvbn-ts/language-ro'),
  ])
    .then(([core, common, en, ro]) => {
      const zxcvbn = new core.ZxcvbnFactory({
        translations: en.translations,
        graphs: common.adjacencyGraphs,
        dictionary: { ...common.dictionary, ...en.dictionary, ...plainWords(ro.dictionary) },
      });
      return (password: string, userInputs: string[]) => {
        const result = zxcvbn.check(password, userInputs);
        return {
          score: result.score,
          crackTime: result.crackTimes.offlineSlowHashingXPerSecond.display,
          guessesLog10: result.guessesLog10,
          sequence: result.sequence,
        };
      };
    })
    .catch((error: unknown) => {
      estimatorPromise = undefined;
      throw error;
    });
  return estimatorPromise;
}

async function check(password: string, userInputs: string[]): Promise<Check> {
  const estimate = await loadEstimator();
  const inputs = userInputs.filter(Boolean);
  const typed = estimate(password, inputs);
  const plain = withoutDiacritics(password);
  if (plain === password) return typed;
  const simplified = estimate(plain, [...inputs, ...inputs.map(withoutDiacritics)]);
  return simplified.guessesLog10 < typed.guessesLog10 ? simplified : typed;
}

export async function estimateStrength(
  password: string,
  userInputs: string[] = [],
): Promise<StrengthEstimate> {
  const { score, crackTime } = await check(password, userInputs);
  return { score, crackTime };
}

export async function estimateMasterPassword(
  password: string,
  userInputs: string[] = [],
): Promise<MasterPasswordEstimate> {
  const { crackTime, guessesLog10, sequence } = await check(password, userInputs);
  return {
    score: toMasterPasswordScore(guessesLog10),
    crackTime,
    guessesLog10,
    reasons: weaknessReasons(sequence),
  };
}

export function toMasterPasswordScore(guessesLog10: number): number {
  const { fair, good, strong } = MASTER_PASSWORD_GUESSES_LOG10;
  if (guessesLog10 >= strong) return 4;
  if (guessesLog10 >= good) return MIN_MASTER_PASSWORD_SCORE;
  return guessesLog10 >= fair ? 2 : 1;
}

export function weaknessReasons(sequence: MatchedPart[]): WeaknessReason[] {
  return [...new Set(sequence.flatMap((part) => weaknessReason(part) ?? []))];
}

function weaknessReason({ pattern, dictionaryName }: MatchedPart): WeaknessReason | undefined {
  switch (pattern) {
    case 'dictionary':
      if (dictionaryName === 'userInputs') return 'personal';
      return /^(first|last)names/.test(dictionaryName ?? '') ? 'name' : 'common';
    case 'regex':
    case 'date':
      return 'date';
    case 'spatial':
      return 'keyboard';
    case 'sequence':
    case 'wordSequence':
      return 'sequence';
    case 'repeat':
      return 'repeat';
    default:
      return undefined;
  }
}

export function toStrengthLevel(password: string, score: number): StrengthLevel {
  if (!password) return 0;
  return Math.min(4, Math.max(1, score)) as StrengthLevel;
}

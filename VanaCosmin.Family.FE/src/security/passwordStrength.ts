import type { StrengthLevel } from '~/components/StrengthMeter';

export const MIN_MASTER_PASSWORD_SCORE = 3;

export interface StrengthEstimate {
  score: number;
  crackTime: string;
}

type Estimator = (password: string, userInputs: string[]) => StrengthEstimate;

let estimatorPromise: Promise<Estimator> | undefined;

function loadEstimator(): Promise<Estimator> {
  estimatorPromise ??= Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
  ])
    .then(([core, common, en]) => {
      core.zxcvbnOptions.setOptions({
        translations: en.translations,
        graphs: common.adjacencyGraphs,
        dictionary: { ...common.dictionary, ...en.dictionary },
      });
      return (password: string, userInputs: string[]) => {
        const result = core.zxcvbn(password, userInputs);
        return {
          score: result.score,
          crackTime: String(result.crackTimesDisplay.offlineSlowHashing1e4PerSecond),
        };
      };
    })
    .catch((error: unknown) => {
      estimatorPromise = undefined;
      throw error;
    });
  return estimatorPromise;
}

export async function estimateStrength(
  password: string,
  userInputs: string[] = [],
): Promise<StrengthEstimate> {
  const estimate = await loadEstimator();
  return estimate(password, userInputs.filter(Boolean));
}

export function toStrengthLevel(password: string, score: number): StrengthLevel {
  if (!password) return 0;
  return Math.min(4, Math.max(1, score)) as StrengthLevel;
}

import type { StrengthLevel } from '~/components/StrengthMeter';
import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  type PassphraseOptions,
  type PasswordOptions,
} from '~/crypto';

export type GeneratorMode = 'password' | 'passphrase';

export interface GeneratorSettings {
  mode: GeneratorMode;
  password: PasswordOptions;
  passphrase: PassphraseOptions;
}

export const SEPARATORS = [
  { value: '-', label: 'generatorSeparatorHyphen' },
  { value: '.', label: 'generatorSeparatorDot' },
  { value: '_', label: 'generatorSeparatorUnderscore' },
  { value: ' ', label: 'generatorSeparatorSpace' },
  { value: '', label: 'generatorSeparatorNone' },
];

const initialSettings = (): GeneratorSettings => ({
  mode: 'password',
  password: { ...DEFAULT_PASSWORD_OPTIONS },
  passphrase: { ...DEFAULT_PASSPHRASE_OPTIONS },
});

let remembered = initialSettings();

export const rememberedSettings = (): GeneratorSettings => remembered;
export const rememberSettings = (settings: GeneratorSettings) => {
  remembered = settings;
};
export const resetRememberedSettings = () => {
  remembered = initialSettings();
};

export const entropyToStrengthLevel = (bits: number): StrengthLevel =>
  bits <= 0 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;

import { beforeAll, describe, expect, it } from 'vitest';

import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  loadWordlist,
  PASSPHRASE_WORDS_MAX,
  PASSPHRASE_WORDS_MIN,
  passphraseEntropyBits,
  PASSWORD_LENGTH_MAX,
  PASSWORD_LENGTH_MIN,
  passwordClasses,
  passwordEntropyBits,
  type PasswordOptions,
} from '..';
import { initSodium } from '../sodium';

beforeAll(async () => {
  await initSodium();
});

const options = (changes: Partial<PasswordOptions> = {}): PasswordOptions => ({
  ...DEFAULT_PASSWORD_OPTIONS,
  ...changes,
});

const UPPER = /[A-Z]/;
const LOWER = /[a-z]/;
const DIGIT = /[0-9]/;
const SYMBOL = /[!@#$%^&*\-_=+?]/;

describe('generatePassword', () => {
  it('always has the requested length and a character of every enabled class', () => {
    for (let run = 0; run < 300; run++) {
      const length = PASSWORD_LENGTH_MIN + (run % 20);
      const password = generatePassword(options({ length }));
      expect(password).toHaveLength(length);
      expect(password).toMatch(UPPER);
      expect(password).toMatch(LOWER);
      expect(password).toMatch(DIGIT);
      expect(password).toMatch(SYMBOL);
    }
  });

  it('accepts the length limits', () => {
    expect(generatePassword(options({ length: PASSWORD_LENGTH_MIN }))).toHaveLength(8);
    expect(generatePassword(options({ length: PASSWORD_LENGTH_MAX }))).toHaveLength(128);
  });

  it('rejects lengths outside 8 to 128 and non-integers', () => {
    for (const length of [7, 129, 0, -1, 12.5, Number.NaN]) {
      expect(() => generatePassword(options({ length }))).toThrow(RangeError);
    }
  });

  it('rejects options with no character class', () => {
    expect(() =>
      generatePassword(options({ upper: false, lower: false, digits: false, symbols: false })),
    ).toThrow(RangeError);
  });

  it('uses only the one class that is enabled', () => {
    const only = (changes: Partial<PasswordOptions>) =>
      generatePassword(
        options({ upper: false, lower: false, digits: false, symbols: false, ...changes }),
      );
    expect(only({ digits: true, length: 64 })).toMatch(/^[0-9]+$/);
    expect(only({ upper: true, length: 64 })).toMatch(/^[A-Z]+$/);
    expect(only({ lower: true, length: 64 })).toMatch(/^[a-z]+$/);
    expect(only({ symbols: true, length: 64 })).toMatch(/^[!@#$%^&*\-_=+?]+$/);
  });

  it('leaves out look-alike characters when asked to', () => {
    for (let run = 0; run < 200; run++) {
      expect(generatePassword(options({ length: 64 }))).not.toMatch(/[Il1O0]/);
    }
    const all = generatePassword(options({ avoidAmbiguous: false, length: 128 }));
    expect(all).toHaveLength(128);
  });

  it('can contain look-alike characters when they are allowed', () => {
    const seen = new Set<string>();
    for (let run = 0; run < 100; run++) {
      for (const char of generatePassword(options({ avoidAmbiguous: false, length: 128 }))) {
        seen.add(char);
      }
    }
    for (const char of 'Il1O0') expect(seen.has(char)).toBe(true);
  });

  it('draws every allowed character with roughly the same frequency', () => {
    const counts = new Map<string, number>();
    for (let run = 0; run < 100; run++) {
      for (const char of generatePassword(options({ symbols: false, length: 128 }))) {
        counts.set(char, (counts.get(char) ?? 0) + 1);
      }
    }
    const pool = passwordClasses(options({ symbols: false })).flat();
    expect(pool).toHaveLength(24 + 25 + 8);
    const expected = 12_800 / pool.length;
    for (const char of pool) {
      expect(counts.get(char) ?? 0, char).toBeGreaterThan(expected * 0.6);
      expect(counts.get(char) ?? 0, char).toBeLessThan(expected * 1.4);
    }
    expect([...counts.keys()].every((char) => pool.includes(char))).toBe(true);
  });

  it('does not make the first character predictable by class', () => {
    const firstClasses = new Set<string>();
    for (let run = 0; run < 200; run++) {
      const [first] = generatePassword(options({ length: 8 }));
      firstClasses.add(
        UPPER.test(first) ? 'U' : LOWER.test(first) ? 'L' : DIGIT.test(first) ? 'D' : 'S',
      );
    }
    expect(firstClasses.size).toBe(4);
  });
});

describe('generatePassphrase', () => {
  const words = Array.from(
    { length: 50 },
    (_, index) => `word${String.fromCharCode(97 + (index % 26))}${index}`,
  );
  const passphrase = (changes = {}) =>
    generatePassphrase({ ...DEFAULT_PASSPHRASE_OPTIONS, ...changes }, words);

  it('joins the requested number of words with the separator', () => {
    for (const separator of ['-', '.', ' ']) {
      const result = passphrase({ words: 6, separator, includeNumber: false, capitalize: false });
      const parts = result.split(separator);
      expect(parts).toHaveLength(6);
      expect(parts.every((part) => words.includes(part))).toBe(true);
    }
    const joined = passphrase({ words: 3, separator: '', includeNumber: false, capitalize: false });
    expect(joined).toMatch(/^(word[a-z]\d+){3}$/);
  });

  it('accepts 3 to 12 words and rejects other counts', () => {
    expect(passphrase({ words: PASSPHRASE_WORDS_MIN }).split('-')).toHaveLength(3);
    expect(passphrase({ words: PASSPHRASE_WORDS_MAX }).split('-')).toHaveLength(12);
    for (const count of [2, 13, 0, 4.5]) {
      expect(() => passphrase({ words: count })).toThrow(RangeError);
    }
  });

  it('capitalizes every word when asked to', () => {
    const result = passphrase({ words: 8, includeNumber: false, capitalize: true });
    expect(result.split('-').every((word) => /^W/.test(word))).toBe(true);
    expect(passphrase({ words: 8, includeNumber: false, capitalize: false })).not.toMatch(/W/);
  });

  it('adds exactly one digit when a number is included', () => {
    for (let run = 0; run < 50; run++) {
      const result = generatePassphrase(
        { words: 4, separator: '-', capitalize: false, includeNumber: true },
        ['alpha', 'bravo', 'charlie'],
      );
      expect(result.match(/\d/g)).toHaveLength(1);
      expect(result.split('-')).toHaveLength(4);
    }
    const without = generatePassphrase(
      { words: 4, separator: '-', capitalize: false, includeNumber: false },
      ['alpha', 'bravo', 'charlie'],
    );
    expect(without).not.toMatch(/\d/);
  });

  it('picks every word of the list eventually and nothing else', () => {
    const list = ['one', 'two', 'three', 'four'];
    const seen = new Set<string>();
    for (let run = 0; run < 100; run++) {
      const result = generatePassphrase(
        { words: 12, separator: ' ', capitalize: false, includeNumber: false },
        list,
      );
      result.split(' ').forEach((word) => seen.add(word));
    }
    expect([...seen].sort()).toEqual([...list].sort());
  });

  it('rejects an empty wordlist', () => {
    expect(() => generatePassphrase(DEFAULT_PASSPHRASE_OPTIONS, [])).toThrow(RangeError);
  });
});

describe('entropy', () => {
  it('is length times log2 of the pool size for a password', () => {
    const pool = passwordClasses(options()).flat().length;
    expect(pool).toBe(24 + 25 + 8 + 13);
    expect(passwordEntropyBits(options({ length: 20 }))).toBeCloseTo(20 * Math.log2(pool), 10);
  });

  it('grows with the length and with the pool', () => {
    const digitsOnly = options({ upper: false, lower: false, symbols: false, length: 10 });
    expect(passwordEntropyBits(digitsOnly)).toBeCloseTo(10 * Math.log2(8), 10);
    expect(passwordEntropyBits({ ...digitsOnly, length: 20 })).toBeCloseTo(
      2 * passwordEntropyBits(digitsOnly),
      10,
    );
    expect(passwordEntropyBits({ ...digitsOnly, avoidAmbiguous: false })).toBeCloseTo(
      10 * Math.log2(10),
      10,
    );
  });

  it('is 0 without any character class', () => {
    expect(
      passwordEntropyBits(options({ upper: false, lower: false, digits: false, symbols: false })),
    ).toBe(0);
  });

  it('is words times log2 of the list size for a passphrase, plus the optional digit', () => {
    const plain = { words: 5, separator: '-', capitalize: true, includeNumber: false };
    expect(passphraseEntropyBits(plain, 7776)).toBeCloseTo(5 * Math.log2(7776), 10);
    expect(passphraseEntropyBits({ ...plain, includeNumber: true }, 7776)).toBeCloseTo(
      5 * Math.log2(7776) + Math.log2(5) + Math.log2(10),
      10,
    );
  });
});

describe('loadWordlist', () => {
  it('loads the 7,776 distinct words of the EFF large list', async () => {
    const list = await loadWordlist();
    expect(list).toHaveLength(7776);
    expect(new Set(list).size).toBe(7776);
    expect(list.every((word) => /^[a-z-]+$/.test(word))).toBe(true);
    expect(list).toContain('abacus');
    expect(await loadWordlist()).toBe(list);
  });

  it('feeds the passphrase generator', async () => {
    const list = await loadWordlist();
    const result = generatePassphrase(DEFAULT_PASSPHRASE_OPTIONS, list);
    expect(result.split('-')).toHaveLength(5);
  });
});

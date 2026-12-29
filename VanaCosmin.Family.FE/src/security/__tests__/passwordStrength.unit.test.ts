import { beforeAll, describe, expect, it } from 'vitest';

import {
  estimateMasterPassword,
  estimateStrength,
  MIN_MASTER_PASSWORD_SCORE,
  toMasterPasswordScore,
  toStrengthLevel,
  weaknessReasons,
} from '../passwordStrength';

const WORD_LIST_LOAD_TIMEOUT_MS = 30_000;

beforeAll(async () => {
  await estimateMasterPassword('load the word lists');
}, WORD_LIST_LOAD_TIMEOUT_MS);

describe('master password strength', () => {
  it.each([
    'Sunshine2024!!',
    'Liverpool1987!',
    'iloveyou forever',
    'Barcelona2019!!',
    'Password123456!',
    'parolamea2024!',
    'Dragos1985Maria!',
    'casa mare frumoasa',
    'te iubesc mult',
    'CâineleMeuFlorin2015',
    'summer winter autumn',
    'aaaaaaaaaaaaaaaa',
  ])('refuses "%s"', async (password) => {
    const { score } = await estimateMasterPassword(password);

    expect(score).toBeLessThan(MIN_MASTER_PASSWORD_SCORE);
  });

  it.each([
    'lantern orbit velvet ninety',
    'Velvet-Comet-Juniper-41',
    'umbrela verde lingura munte',
    'umbrelă verde lingură munte',
    'fluture galben ciorba tractor',
    'Kq7!mzR2#vLp9x',
    'x9TmKw3qLz7Bnd',
  ])('accepts "%s"', async (password) => {
    const { score, crackTime } = await estimateMasterPassword(password);

    expect(score).toBeGreaterThanOrEqual(MIN_MASTER_PASSWORD_SCORE);
    expect(crackTime).not.toBe('');
  });

  it('gives no credit for diacritics', async () => {
    const typed = await estimateMasterPassword('văzut mâine poți');
    const plain = await estimateMasterPassword('vazut maine poti');

    expect(typed.guessesLog10).toBeLessThanOrEqual(plain.guessesLog10);
  });

  it('counts the email and the other passwords as known words', async () => {
    const password = 'quokka-brisket-tundra';
    const result = await estimateMasterPassword(password, ['ana@example.com', password]);

    expect(result.score).toBeLessThan(MIN_MASTER_PASSWORD_SCORE);
    expect(result.reasons).toEqual(['personal']);
  });

  it('counts a known word also when only the diacritics differ', async () => {
    const result = await estimateMasterPassword('tărâmșopârlă', ['taramsoparla']);

    expect(result.reasons).toEqual(['personal']);
  });

  it('turns guesses into the score at the limits', () => {
    expect([0, 7.9, 8, 12.99, 13, 15.9, 16, 30].map(toMasterPasswordScore)).toEqual([
      1, 1, 2, 2, 3, 3, 4, 4,
    ]);
  });

  it('names each kind of weakness once', () => {
    expect(
      weaknessReasons([
        { pattern: 'dictionary', dictionaryName: 'passwords-common' },
        { pattern: 'dictionary', dictionaryName: 'commonWords-ro' },
        { pattern: 'dictionary', dictionaryName: 'firstnames-ro' },
        { pattern: 'dictionary', dictionaryName: 'userInputs' },
        { pattern: 'bruteforce' },
        { pattern: 'separator' },
        { pattern: 'regex' },
        { pattern: 'date' },
        { pattern: 'spatial' },
        { pattern: 'sequence' },
        { pattern: 'repeat' },
      ]),
    ).toEqual(['common', 'name', 'personal', 'date', 'keyboard', 'sequence', 'repeat']);
  });
});

describe('strength', () => {
  it('rates common passwords below the master password minimum', async () => {
    const { score } = await estimateStrength('password1234');

    expect(score).toBeLessThan(MIN_MASTER_PASSWORD_SCORE);
  });

  it('rates a random four-word passphrase as strong enough', async () => {
    const { score, crackTime } = await estimateStrength('Velvet-Comet-Juniper-41');

    expect(score).toBeGreaterThanOrEqual(MIN_MASTER_PASSWORD_SCORE);
    expect(crackTime).not.toBe('');
  });

  it('counts the user inputs (email, login password) as known words', async () => {
    const inputs = ['ana@example.com', 'quokka-brisket-tundra'];
    const without = await estimateStrength('quokka-brisket-tundra');
    const withInputs = await estimateStrength('quokka-brisket-tundra', inputs);

    expect(withInputs.score).toBeLessThan(without.score);
  });

  it('maps scores onto the meter, 0 only for an empty field', () => {
    expect(toStrengthLevel('', 4)).toBe(0);
    expect(toStrengthLevel('a', 0)).toBe(1);
    expect(toStrengthLevel('abc', 2)).toBe(2);
    expect(toStrengthLevel('abcd', 4)).toBe(4);
  });
});

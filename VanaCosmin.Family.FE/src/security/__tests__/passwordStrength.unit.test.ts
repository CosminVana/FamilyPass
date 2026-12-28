import { describe, expect, it } from 'vitest';

import { estimateStrength, MIN_MASTER_PASSWORD_SCORE, toStrengthLevel } from '../passwordStrength';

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

import { describe, expect, it } from 'vitest';

import {
  entropyToStrengthLevel,
  rememberedSettings,
  rememberSettings,
  resetRememberedSettings,
} from '../common';

describe('entropyToStrengthLevel', () => {
  it('maps entropy onto the four meter levels', () => {
    expect(entropyToStrengthLevel(0)).toBe(0);
    expect(entropyToStrengthLevel(20)).toBe(1);
    expect(entropyToStrengthLevel(39.9)).toBe(1);
    expect(entropyToStrengthLevel(40)).toBe(2);
    expect(entropyToStrengthLevel(59.9)).toBe(2);
    expect(entropyToStrengthLevel(60)).toBe(3);
    expect(entropyToStrengthLevel(79.9)).toBe(3);
    expect(entropyToStrengthLevel(80)).toBe(4);
    expect(entropyToStrengthLevel(200)).toBe(4);
  });
});

describe('remembered settings', () => {
  it('start from the defaults, keep what was set and can be reset', () => {
    resetRememberedSettings();
    expect(rememberedSettings().mode).toBe('password');
    expect(rememberedSettings().password.length).toBe(20);

    rememberSettings({ ...rememberedSettings(), mode: 'passphrase' });
    expect(rememberedSettings().mode).toBe('passphrase');

    resetRememberedSettings();
    expect(rememberedSettings().mode).toBe('password');
  });
});

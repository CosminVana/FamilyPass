export type PreferencesResponse = {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
};

export const DEFAULT_PREFERENCES: PreferencesResponse = {
  autoLockMinutes: 15,
  clipboardClearSeconds: 30,
};

const RANGES: Record<keyof PreferencesResponse, { min: number; max: number }> = {
  autoLockMinutes: { min: 1, max: 240 },
  clipboardClearSeconds: { min: 5, max: 300 },
};

export function withinRange(saved: Partial<PreferencesResponse> | null): PreferencesResponse {
  const pick = (name: keyof PreferencesResponse) => {
    const value = saved?.[name];
    const { min, max } = RANGES[name];
    return Number.isInteger(value) && value! >= min && value! <= max
      ? value!
      : DEFAULT_PREFERENCES[name];
  };
  return {
    autoLockMinutes: pick('autoLockMinutes'),
    clipboardClearSeconds: pick('clipboardClearSeconds'),
  };
}

import { DEFAULT_PREFERENCES, type PreferencesResponse, usePreferencesQuery } from '~/store';

export const usePreferences = (): PreferencesResponse => {
  const { data } = usePreferencesQuery();
  return data ?? DEFAULT_PREFERENCES;
};

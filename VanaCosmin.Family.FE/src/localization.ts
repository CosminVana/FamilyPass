import i18next, { type Resource } from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';

import translationEn from './locales/en/translation.json';

type SupportedLanguages = 'en' | 'ro';

const resources: Resource = {
  en: { translation: translationEn },
};

export const i18n = i18next
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    detection: {
      order: ['navigator', 'htmlTag'],
      caches: [],
    },
    interpolation: {
      escapeValue: false,
    },
  });

export { i18next };

export const getDateLocalization = (language?: SupportedLanguages) => {
  switch (language) {
    case 'ro':
      return 'ro-RO';
    case 'en':
      return 'en-GB';
    default:
      return 'en-US';
  }
};

export const formatDateToEULocale = (
  potentialDate: string | Date,
  options?: Intl.DateTimeFormatOptions,
) =>
  potentialDate
    ? `${new Date(potentialDate).toLocaleDateString(getDateLocalization('en'), options)}`
    : '';

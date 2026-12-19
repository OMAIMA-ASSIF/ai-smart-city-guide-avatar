/**
 * i18n Configuration
 * Multi-language support for the Travel Guide app
 */
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import fr from './locales/fr.json';

// Get device language, fallback to French
const getDeviceLanguage = (): string => {
    const deviceLocale = Localization.getLocales()[0]?.languageCode || 'fr';
    if (['fr', 'en'].includes(deviceLocale)) {
        return deviceLocale;
    }
    return 'fr';
};

i18n.use(initReactI18next).init({
    resources: {
        fr: { translation: fr },
        en: { translation: en },
    },
    lng: getDeviceLanguage(),
    fallbackLng: 'fr',
    interpolation: {
        escapeValue: false,
    },
    react: {
        useSuspense: false,
    },
});

export default i18n;

/**
 * i18n Configuration
 * Multi-language support for the Travel Guide app
 */
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import ar from './locales/ar.json';
import en from './locales/en.json';
import fr from './locales/fr.json';
import arAuth from './locales/ar.auth.json';
import arItinerary from './locales/ar.itinerary.json';
import arProfile from './locales/ar.profile.json';
import enAuth from './locales/en.auth.json';
import enItinerary from './locales/en.itinerary.json';
import enProfile from './locales/en.profile.json';
import frAuth from './locales/fr.auth.json';
import frItinerary from './locales/fr.itinerary.json';
import frProfile from './locales/fr.profile.json';

// Get device language, fallback to French
const getDeviceLanguage = (): string => {
    const deviceLocale = Localization.getLocales()[0]?.languageCode || 'fr';
    if (['fr', 'en', 'ar'].includes(deviceLocale)) {
        return deviceLocale;
    }
    return 'fr';
};

export const isRtlLanguage = (lang: string | undefined): boolean =>
    Boolean(lang && lang.toLowerCase().startsWith('ar'));

export const applyDocumentDirection = (lang: string): void => {
    if (typeof document === 'undefined' || !document.documentElement) return;
    document.documentElement.dir = isRtlLanguage(lang) ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
};

i18n.use(initReactI18next).init({
    resources: {
        fr: {
            translation: {
                ...fr,
                auth: { ...fr.auth, ...frAuth },
                itinerary: frItinerary,
                profile: { ...fr.profile, ...frProfile },
            },
        },
        en: {
            translation: {
                ...en,
                auth: { ...en.auth, ...enAuth },
                itinerary: enItinerary,
                profile: { ...en.profile, ...enProfile },
            },
        },
        ar: {
            translation: {
                ...ar,
                auth: { ...ar.auth, ...arAuth },
                itinerary: arItinerary,
                profile: { ...ar.profile, ...arProfile },
            },
        },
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

applyDocumentDirection(i18n.language || 'fr');
i18n.on('languageChanged', applyDocumentDirection);

export default i18n;

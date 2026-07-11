/**
 * localeDetector.ts — Locale Detection & Language Preferences
 *
 * Detects the user's browser/system language preferences and provides
 * utilities for adapting UI strings and Puter window content dynamically
 * to align with global user profiles.
 *
 * Per Puter.js Rule 9: "Manage local OS preferences when rendering UI
 * elements inside Puter window panes, adapting visual strings dynamically."
 */

// ─── Types ───

export interface LocaleInfo {
  /** Primary language tag (e.g., "en-US", "fr-FR", "ja-JP") */
  languageTag: string;
  /** ISO 639-1 language code (e.g., "en", "fr", "es", "ja") */
  languageCode: string;
  /** Region code (e.g., "US", "FR", "JP") or empty string */
  regionCode: string;
  /** Human-readable language name in English (e.g., "English", "French") */
  languageName: string;
  /** All accepted language tags from the browser (sorted by preference) */
  acceptedLanguages: string[];
  /** Whether the browser provides language preferences */
  hasLanguagePreferences: boolean;
}

// ─── Language Name Map (ISO 639-1 → English name) ───

const LANGUAGE_NAMES: Record<string, string> = {
  af: 'Afrikaans', ar: 'Arabic', az: 'Azerbaijani', be: 'Belarusian',
  bg: 'Bulgarian', bn: 'Bengali', bs: 'Bosnian', ca: 'Catalan',
  cs: 'Czech', cy: 'Welsh', da: 'Danish', de: 'German',
  el: 'Greek', en: 'English', eo: 'Esperanto', es: 'Spanish',
  et: 'Estonian', eu: 'Basque', fa: 'Persian', fi: 'Finnish',
  fr: 'French', ga: 'Irish', gd: 'Scottish Gaelic', gl: 'Galician',
  gu: 'Gujarati', he: 'Hebrew', hi: 'Hindi', hr: 'Croatian',
  ht: 'Haitian Creole', hu: 'Hungarian', hy: 'Armenian', id: 'Indonesian',
  is: 'Icelandic', it: 'Italian', ja: 'Japanese', jv: 'Javanese',
  ka: 'Georgian', kk: 'Kazakh', km: 'Khmer', kn: 'Kannada',
  ko: 'Korean', ku: 'Kurdish', ky: 'Kyrgyz', la: 'Latin',
  lb: 'Luxembourgish', lo: 'Lao', lt: 'Lithuanian', lv: 'Latvian',
  mg: 'Malagasy', mi: 'Māori', mk: 'Macedonian', ml: 'Malayalam',
  mn: 'Mongolian', mr: 'Marathi', ms: 'Malay', mt: 'Maltese',
  my: 'Burmese', ne: 'Nepali', nl: 'Dutch', no: 'Norwegian',
  pa: 'Punjabi', pl: 'Polish', ps: 'Pashto', pt: 'Portuguese',
  ro: 'Romanian', ru: 'Russian', si: 'Sinhala', sk: 'Slovak',
  sl: 'Slovenian', sm: 'Samoan', sn: 'Shona', so: 'Somali',
  sq: 'Albanian', sr: 'Serbian', st: 'Sesotho', su: 'Sundanese',
  sv: 'Swedish', sw: 'Swahili', ta: 'Tamil', te: 'Telugu',
  tg: 'Tajik', th: 'Thai', tl: 'Filipino', tr: 'Turkish',
  ug: 'Uyghur', uk: 'Ukrainian', ur: 'Urdu', uz: 'Uzbek',
  vi: 'Vietnamese', xh: 'Xhosa', yi: 'Yiddish', yo: 'Yoruba',
  zh: 'Chinese', zu: 'Zulu',
};

// ─── Detection ───

/**
 * Detect the user's primary locale from the browser.
 * Uses navigator.language and navigator.languages with fallbacks.
 *
 * @returns LocaleInfo with detected language preferences
 *
 * @example
 *   const locale = detectLocale();
 *   console.log(locale.languageCode);  // "en"
 *   console.log(locale.languageTag);   // "en-US"
 */
export function detectLocale(): LocaleInfo {
  // Collect accepted languages from the browser
  const acceptedLanguages: string[] = [];

  if (typeof navigator !== 'undefined') {
    // navigator.languages returns preferred languages (most preferred first)
    if (navigator.languages && navigator.languages.length > 0) {
      acceptedLanguages.push(...navigator.languages);
    }

    // navigator.language is the primary language
    if (navigator.language && !acceptedLanguages.includes(navigator.language)) {
      acceptedLanguages.unshift(navigator.language);
    }

    // navigator.userLanguage (IE support)
    if ((navigator as any).userLanguage) {
      const userLang = (navigator as any).userLanguage as string;
      if (!acceptedLanguages.includes(userLang)) {
        acceptedLanguages.push(userLang);
      }
    }
  }

  // Fallback
  const primaryTag = acceptedLanguages[0] || 'en-US';

  // Parse the primary language tag
  const [languageCode, regionCode = ''] = primaryTag.split('-');

  const languageName = LANGUAGE_NAMES[languageCode?.toLowerCase()] || languageCode || 'Unknown';

  return {
    languageTag: primaryTag,
    languageCode: (languageCode || 'en').toLowerCase(),
    regionCode: regionCode.toUpperCase(),
    languageName,
    acceptedLanguages,
    hasLanguagePreferences: acceptedLanguages.length > 0,
  };
}

/**
 * Check if the user's preferred language is right-to-left (RTL).
 * Supports Arabic, Hebrew, Persian/Farsi, Urdu, and others.
 */
export function isRtlLocale(locale?: LocaleInfo): boolean {
  const code = (locale || detectLocale()).languageCode;
  const rtlLanguages = ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ku', 'ckb'];
  return rtlLanguages.includes(code);
}

/**
 * Get the HTML `dir` attribute value based on locale.
 */
export function getHtmlDir(locale?: LocaleInfo): 'ltr' | 'rtl' {
  return isRtlLocale(locale) ? 'rtl' : 'ltr';
}

/**
 * Get the browser's timezone in IANA format (e.g., "America/New_York").
 */
export function detectTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Get common locale ↔ TTS language mapping for puter.ai.txt2speech.
 * Maps browser language codes to Puter TTS language codes.
 */
export function getTtsLanguageForLocale(locale?: LocaleInfo): string {
  const code = (locale || detectLocale()).languageCode;

  // Map ISO 639-1 to TTS language codes
  const ttsLanguages: Record<string, string> = {
    en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE',
    it: 'it-IT', pt: 'pt-BR', ru: 'ru-RU', ja: 'ja-JP',
    ko: 'ko-KR', zh: 'zh-CN', ar: 'ar-SA', nl: 'nl-NL',
    pl: 'pl-PL', tr: 'tr-TR', sv: 'sv-SE', da: 'da-DK',
    fi: 'fi-FI', no: 'nb-NO', cs: 'cs-CZ', ro: 'ro-RO',
    hu: 'hu-HU', th: 'th-TH', vi: 'vi-VN', hi: 'hi-IN',
  };

  return ttsLanguages[code] || 'en-US';
}

/**
 * Get a user-friendly string describing the user's locale for display/AI context.
 */
export function getLocaleSummary(): string {
  const locale = detectLocale();
  const tz = detectTimezone();
  const dir = getHtmlDir(locale);

  const parts = [
    `Language: ${locale.languageName} (${locale.languageTag})`,
    `Region: ${locale.regionCode || 'Unknown'}`,
    `Timezone: ${tz}`,
    `Text direction: ${dir}`,
  ];

  if (locale.acceptedLanguages.length > 1) {
    parts.push(`Accepted: ${locale.acceptedLanguages.join(', ')}`);
  }

  return parts.join(' · ');
}

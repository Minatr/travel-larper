/**
 * Which languages the interface speaks, and which one a visitor gets. Kept apart from index.ts, which configures
 * i18next as soon as it is imported, so that this logic can be tested on its own.
 */

/** Languages the interface is translated into. */
export const SUPPORTED_LANGUAGES = ['en', 'fr'] as const

/** One of the supported languages. */
export type Language = (typeof SUPPORTED_LANGUAGES)[number]

/** Used when the browser asks for no supported language. */
export const DEFAULT_LANGUAGE: Language = 'en'

/** Whether value is a language the interface speaks. */
export function isLanguage(value: string): value is Language {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(value)
}

/**
 * Picks the first browser language we support, ignoring the region (`fr-CA` counts as `fr`), and falls back to English.
 * The browser gives its languages in order of preference (`navigator.languages`).
 */
export function detectLanguage(browserLanguages: readonly string[]): Language {
  for (const tag of browserLanguages) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLanguage(base)) {
      return base
    }
  }
  return DEFAULT_LANGUAGE
}

/** The name of a language in that language, capitalized ("English", "Français"): how its speakers look for it. */
export function nativeLanguageName(language: Language): string {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1)
}

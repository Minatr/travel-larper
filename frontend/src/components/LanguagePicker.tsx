import { useTranslation } from 'react-i18next'

import { useLanguageSetting } from '../hooks/useLanguageSetting.ts'
import { isLanguage, nativeLanguageName, SUPPORTED_LANGUAGES } from '../i18n/languages.ts'
import { AuthError } from './AuthForm.tsx'

/** The language of the interface, saved in the profile as soon as it is picked. */
export function LanguagePicker() {
  const { t, i18n } = useTranslation()
  const { state, choose } = useLanguageSetting()
  // The one being saved shows as picked already.
  const picked = state.kind === 'saving' ? state.language : i18n.language

  return (
    <fieldset disabled={state.kind === 'saving'}>
      <legend className="mb-1.5 text-[0.625rem] font-semibold tracking-[0.18em] text-ink uppercase">
        {t('profile.settings.language')}
      </legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {SUPPORTED_LANGUAGES.map((language) => (
          <label
            key={language}
            lang={language}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-[0.9375rem]"
          >
            <input
              type="radio"
              name="language"
              value={language}
              checked={picked === language}
              onChange={(event) => {
                if (isLanguage(event.target.value)) {
                  void choose(event.target.value)
                }
              }}
              className="size-4.5 accent-primary [color-scheme:light] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            {nativeLanguageName(language)}
          </label>
        ))}
      </div>
      {state.kind === 'failed' && <AuthError>{t('profile.settings.languageFailed')}</AuthError>}
    </fieldset>
  )
}

import { useTranslation } from 'react-i18next'

/**
 * While a page loaded on demand downloads: a paper note in the middle of the dark ground, shown after a short wait
 * only (tag-appear-late), so that a quick load shows nothing.
 */
export function PageLoading() {
  const { t } = useTranslation()
  return (
    <p
      role="status"
      className="tag-appear-late absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md bg-card px-4 py-2 text-sm text-card-foreground shadow-lg"
    >
      {t('app.loading')}
    </p>
  )
}

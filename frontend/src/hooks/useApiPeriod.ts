import { useSearchParams } from 'react-router'

import type { ApiUsagePeriod } from '../models/admin.ts'

/**
 * The period of the API usage, kept in the URL (`?period=30d`) so that a page can be shared and the back button
 * returns to the previous period. The last 24 hours by default, and for any unknown value.
 */
export function useApiPeriod(): [ApiUsagePeriod, (period: ApiUsagePeriod) => void] {
  const [searchParams, setSearchParams] = useSearchParams()
  const period: ApiUsagePeriod = searchParams.get('period') === '30d' ? '30d' : '24h'

  function setPeriod(next: ApiUsagePeriod) {
    setSearchParams(next === '24h' ? {} : { period: next })
  }

  return [period, setPeriod]
}

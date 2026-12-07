import type { AdminOverview, ApiServiceUsageDetail, ApiUsageList, ApiUsagePeriod } from '../models/admin.ts'
import type { ApiErrorCode } from '../models/error.ts'
import { readErrorCode } from './apiError.ts'

const API_USAGE_URL = '/api/admin/api-usage'

/** Outcome of a read of the admin panel. */
export type AdminResult<T> = { ok: true; data: T } | { ok: false; code: ApiErrorCode }

/** Calls GET /api/admin/api-usage; throws only if the API is unreachable. */
export async function fetchApiUsage(period: ApiUsagePeriod, signal: AbortSignal): Promise<AdminResult<ApiUsageList>> {
  return read(`${API_USAGE_URL}?period=${period}`, signal)
}

/** Calls GET /api/admin/api-usage/{service}; throws only if the API is unreachable. */
export async function fetchApiServiceUsage(
  service: string,
  period: ApiUsagePeriod,
  signal: AbortSignal,
): Promise<AdminResult<ApiServiceUsageDetail>> {
  return read(`${API_USAGE_URL}/${encodeURIComponent(service)}?period=${period}`, signal)
}

/** Calls GET /api/admin/overview; throws only if the API is unreachable. */
export async function fetchAdminOverview(signal: AbortSignal): Promise<AdminResult<AdminOverview>> {
  return read('/api/admin/overview', signal)
}

async function read<T>(url: string, signal: AbortSignal): Promise<AdminResult<T>> {
  const response = await fetch(url, { signal })
  if (response.ok) {
    return { ok: true, data: (await response.json()) as T }
  }
  return { ok: false, code: await readErrorCode(response) }
}

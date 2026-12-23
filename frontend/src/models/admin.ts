import type { components } from './api.gen.ts'

/** An account as the admin panel lists it. */
export type AdminAccount = components['schemas']['AdminAccount']

/** One page of accounts, and the cursor of the next one. */
export type AdminAccountPage = components['schemas']['AdminAccountPage']

/** How many accounts have each status, in the whole list. */
export type AccountCounts = components['schemas']['AccountCounts']

/** Status of an account, also the filter of the list. */
export type AccountStatus = components['schemas']['AccountStatus']

/** A status an admin can give an account. */
export type AccountStatusChange = components['schemas']['UpdateAccountStatusRequest']['status']

/** What an admin can do to an account; unblocking needs a two-factor code. */
export type AccountAction = 'approve' | 'refuse' | 'suspend' | 'unblock'

/**
 * The sections of the admin panel, in the order of its bar: each one is also the end of its URL (/admin/accounts),
 * but the overview, the panel's landing page, at /admin.
 */
export const ADMIN_SECTIONS = ['overview', 'accounts', 'api'] as const

/** A section of the admin panel. */
export type AdminSection = (typeof ADMIN_SECTIONS)[number]

/** What the admin panel hands its sections (React Router's outlet context). */
export type AdminOutletContext = { ownId: string }

/** Same bound as the `q` parameter of GET /admin/users in openapi.yaml. */
export const ACCOUNT_SEARCH_MAX_LENGTH = 100

/** A window of time of the API usage: the last 24 hours, or the last 30 days. */
export type ApiUsagePeriod = components['schemas']['ApiUsagePeriod']

/** Requests to a service by outcome. */
export type ApiCallCounts = components['schemas']['ApiCallCounts']

/** How each external service was used over a period. */
export type ApiUsageList = components['schemas']['ApiUsageList']

/** How one external service was used over a period. */
export type ApiServiceUsage = components['schemas']['ApiServiceUsage']

/** How one external service was used, with its failures, response times and visitors. */
export type ApiServiceUsageDetail = components['schemas']['ApiServiceUsageDetail']

/** A kind of failure of an external service. */
export type ApiErrorKind = components['schemas']['ApiErrorKind']

/** The services the panel has texts for; the API may name a newer one, shown by its raw name until it has some. */
export const API_SERVICE_NAMES = ['wikivoyage', 'photon', 'google_maps', 'nominatim', 'r2'] as const

/** An external service the panel knows. */
export type ApiServiceName = (typeof API_SERVICE_NAMES)[number]

/** Whether the panel has texts for `service`. */
export function isKnownApiService(service: string): service is ApiServiceName {
  return (API_SERVICE_NAMES as readonly string[]).includes(service)
}

/** What needs an admin, and the last 24 hours at a glance. */
export type AdminOverview = components['schemas']['AdminOverview']

/** A service with many failures in the last 24 hours. */
export type AdminFailingService = components['schemas']['AdminFailingService']

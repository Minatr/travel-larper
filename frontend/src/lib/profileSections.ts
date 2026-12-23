/** The profile page, open to active accounts only: its overview, and its sections below. */
export const PROFILE_PATH = '/profile'

/** The settings: apart from the sections, behind a gear on a phone and at the bottom of the side panel. */
export const PROFILE_SETTINGS_PATH = `${PROFILE_PATH}/settings`

/** A section of the profile, in the order of its tabs and of its side panel. */
export type ProfileSection = 'overview' | 'trips' | 'places' | 'countries'

/** Each section and its address, in the order of the tabs. */
export const PROFILE_SECTIONS: readonly { section: ProfileSection; path: string }[] = [
  { section: 'overview', path: PROFILE_PATH },
  { section: 'trips', path: `${PROFILE_PATH}/trips` },
  { section: 'places', path: `${PROFILE_PATH}/places` },
  { section: 'countries', path: `${PROFILE_PATH}/countries` },
]

/** A page of the profile's booklet: its sections, then the settings, the last tab. */
export type ProfilePage = ProfileSection | 'settings'

/** The tabs of the booklet, in order: a swipe on a phone goes to the next or the previous one. */
export const PROFILE_TABS: readonly { page: ProfilePage; path: string }[] = [
  ...PROFILE_SECTIONS.map(({ section, path }) => ({ page: section, path })),
  { page: 'settings', path: PROFILE_SETTINGS_PATH },
]

/** The index of the tab open at `pathname` (its subpages included), or -1 outside the profile. */
export function profileTabIndex(pathname: string): number {
  const path = pathname.replace(/\/+$/, '')
  return PROFILE_TABS.findIndex((tab) =>
    tab.path === PROFILE_PATH ? path === PROFILE_PATH : path === tab.path || path.startsWith(`${tab.path}/`),
  )
}

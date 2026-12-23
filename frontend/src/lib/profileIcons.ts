import { Globe, House, type LucideIcon, MapPin, Send, Settings2 } from 'lucide-react'

import type { ProfileSection } from './profileSections.ts'

/** The icon of each section of the profile, the same in its side panel, its tabs and the account passport. */
export const PROFILE_ICONS: Record<ProfileSection | 'settings', LucideIcon> = {
  overview: House,
  trips: Send,
  places: MapPin,
  countries: Globe,
  settings: Settings2,
}

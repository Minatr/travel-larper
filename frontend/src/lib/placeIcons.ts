import { BedDouble, Landmark, type LucideIcon, MapPin, Martini, ShoppingBag, TreePine, Utensils } from 'lucide-react'

import type { PlaceCategory } from '../models/place.ts'

/** The icon of each category, drawn on its pins and dots. */
export const PLACE_ICONS: Record<PlaceCategory, LucideIcon> = {
  visit: Landmark,
  nature: TreePine,
  food: Utensils,
  nightlife: Martini,
  shopping: ShoppingBag,
  lodging: BedDouble,
  other: MapPin,
}

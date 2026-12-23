import { useTranslation } from 'react-i18next'

import type { WorldShapesState } from '../hooks/useWorldShapes.ts'
import { countryName } from '../lib/countryName.ts'
import { type CountryVisit, isVisited } from '../lib/countryVisits.ts'
import { WORLD_MAP_COLORS, WORLD_MAP_HEIGHT, WORLD_MAP_WIDTH } from '../lib/worldMap.ts'

// Id of the hatching of the planned countries: one world map per page.
const PLANNED_PATTERN = 'world-map-planned'

/**
 * The flat world map of the profile's "Countries" section: the countries visited in full, those only planned (places
 * to visit there) hatched, the others plain. A picture to look at, not a way in: the globe opens the countries, the
 * register beside it too. A country's name shows on hover.
 */
export function WorldMap({ shapes, visits }: { shapes: WorldShapesState; visits: readonly CountryVisit[] }) {
  const { t, i18n } = useTranslation()
  const visited = new Set(visits.filter(isVisited).map(({ code }) => code))
  const planned = new Set(visits.filter((visit) => !isVisited(visit)).map(({ code }) => code))
  const fill = (code: string) =>
    visited.has(code)
      ? WORLD_MAP_COLORS.visited
      : planned.has(code)
        ? `url(#${PLANNED_PATTERN})`
        : WORLD_MAP_COLORS.land

  return (
    <div className="overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_rgb(23_25_30/0.25)]">
      <svg
        viewBox={`0 0 ${String(WORLD_MAP_WIDTH)} ${String(WORLD_MAP_HEIGHT)}`}
        role="img"
        aria-label={t('profile.countries.mapLabel', { visited: visited.size, planned: planned.size })}
        className="block h-auto w-full"
        style={{ backgroundColor: WORLD_MAP_COLORS.sea }}
      >
        <defs>
          <pattern
            id={PLANNED_PATTERN}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill={WORLD_MAP_COLORS.land} />
            <rect width="2.5" height="6" fill={WORLD_MAP_COLORS.visited} />
          </pattern>
        </defs>
        {shapes.kind === 'ready' &&
          shapes.shapes.map(({ code, path }) => (
            <path key={code} d={path} fill={fill(code)} stroke={WORLD_MAP_COLORS.sea} strokeWidth={0.6}>
              <title>{countryName(code, i18n.language)}</title>
            </path>
          ))}
      </svg>
    </div>
  )
}

/** The key of the world map: visited in full, planned hatched. */
export function WorldMapLegend() {
  const { t } = useTranslation()
  const swatch = 'inline-block h-3 w-4 rounded-[2px] ring-1 ring-card-foreground/20'
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-card-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className={swatch} style={{ backgroundColor: WORLD_MAP_COLORS.visited }} />
        {t('profile.countries.legendVisited')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className={swatch}
          style={{
            background: `repeating-linear-gradient(45deg, ${WORLD_MAP_COLORS.visited} 0 2px, ${WORLD_MAP_COLORS.land} 2px 5px)`,
          }}
        />
        {t('profile.countries.legendPlanned')}
      </span>
    </p>
  )
}

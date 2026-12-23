import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useLibrary } from '../hooks/useLibrary.ts'
import { countryVisits, isVisited } from '../lib/countryVisits.ts'

// Fewest flaps a figure shows, like the boards of an airport: 7 reads 07.
const MIN_FLAPS = 2

/**
 * The overview's figures, as the flaps of an airport board: trips (none until trips exist), places, countries
 * visited. Only to read: the booklet's tabs lead to each. A dash while the library loads, or when it failed.
 */
export function ProfileFigures() {
  const { t } = useTranslation()
  const { state } = useLibrary()
  const figures = useMemo(() => {
    if (state.kind !== 'ready') {
      return null
    }
    return {
      places: state.places.length,
      countries: countryVisits(state.places).filter(isVisited).length,
    }
  }, [state])

  return (
    <dl className="grid grid-cols-3 gap-3">
      <Figure label={t('profile.figures.trips', { count: 0 })} value={0} />
      <Figure label={t('profile.figures.places', { count: figures?.places ?? 0 })} value={figures?.places ?? null} />
      <Figure
        label={t('profile.figures.countries', { count: figures?.countries ?? 0 })}
        value={figures?.countries ?? null}
      />
    </dl>
  )
}

// One figure: a flap per digit (a dash for one not known yet), its label under it.
function Figure({ label, value }: { label: string; value: number | null }) {
  const digits = value === null ? ['–', '–'] : [...String(value).padStart(MIN_FLAPS, '0')]
  return (
    <div className="flex flex-col-reverse items-start gap-1.5">
      <dt className="text-xs text-card-muted-foreground">{label}</dt>
      <dd className="flex gap-[3px]" aria-label={value === null ? undefined : String(value)}>
        {digits.map((digit, index) => (
          <span
            // A flap's place is its identity: the digits change, not the flaps.
            key={index}
            aria-hidden
            className="tag-title relative grid h-12 w-9 place-items-center rounded-[5px] bg-primary text-[1.75rem] text-primary-foreground shadow-[0_2px_4px_rgb(0_0_0/0.3)] after:absolute after:inset-x-0 after:top-1/2 after:h-px after:bg-black/60 sm:h-14 sm:w-10 sm:text-[2rem]"
          >
            {digit}
          </span>
        ))}
      </dd>
    </div>
  )
}

import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import type { CountryMap as CountryMapFiles } from '../lib/countryMap.ts'
import type { Camera } from '../lib/mercatorCamera.ts'
import type { Bounds } from '../lib/geo.ts'
import { useCountryMap } from '../hooks/useCountryMap.ts'
import { useDraftCamera } from '../hooks/useDraftCamera.ts'
import { useDraftMarker } from '../hooks/useDraftMarker.ts'
import type { PlaceDraftControls } from '../hooks/usePlaceDraft.ts'
import { type PlaceFocus, usePlaceFocus } from '../hooks/usePlaceFocus.ts'
import { usePlacePins } from '../hooks/usePlacePins.ts'
import { usePlaceShortcut } from '../hooks/usePlaceShortcut.ts'
import { usePointPick } from '../hooks/usePointPick.ts'
import { useVisibleArea } from '../hooks/useVisibleArea.ts'
import { placedDraft, type Position } from '../lib/placeDraft.ts'
import type { Place } from '../models/place.ts'
import { DraftPin } from './DraftPin.tsx'
import { OriginPin } from './OriginPin.tsx'
import { PlaceAskCard } from './PlaceDraftCards.tsx'

/** Props of {@link CountryMap}. */
type CountryMapProps = {
  /** Name of the country, for screen readers. */
  name: string
  /** Framing of the country, and where its shapes are. */
  data: CountryMapFiles
  /** Area shown: the mainland or an inset; the map glides there when it changes. */
  view: Bounds
  /** Called once the map is fully drawn. */
  onReady: () => void
  /** Called when the map cannot load. */
  onFailed: () => void
  /** Called with the map's camera once set up and after each move. */
  onMove: (camera: Camera) => void
  /** Counts the requests to frame the whole area shown again: the map glides back to it at each new value. */
  reframes: number
  /** Called after each move with whether the map shows the whole area as framed: no need to frame it again then. */
  onFramed: (framed: boolean) => void
  /** The user's places, drawn as pins; null while there are none to show (visitor, loading). */
  places: readonly Place[] | null
  /** The place being added: offered on a right click or a long press, then its pin dragged into place. */
  draft: PlaceDraftControls
  /** The neighbor country whose land holds the place offered, when it has a map: its map is offered instead. */
  askNeighbor: string | null
  /** Called to open the map of the neighbor country `code`, the place on its way following there. */
  onOpenNeighbor: (code: string) => void
  /** A place to glide to, chosen in the search bar. */
  focus: PlaceFocus | null
  /** The distant territory shown, or null for the mainland. */
  area: string | null
  /** The place whose sheet is open: its pin stands out. */
  selectedId: string | null
  /** Called with the id of a clicked pin, or null for a click elsewhere on the map. */
  onSelectPlace: (id: string | null) => void
  /** The point the nearest places are counted from: picked by a click, then shown and dragged. */
  origin: {
    position: Position | null
    picking: boolean
    onPick: (position: Position) => void
    onMove: (position: Position) => void
  }
  /** Called with the part of the map in sight after each move, when given: for "only the area in sight". */
  onVisibleArea?: (area: Bounds) => void
}

/** Detailed map of a country, filling its parent, with the user's places on it and the one being added. */
export function CountryMap({
  name,
  data,
  view,
  onReady,
  onFailed,
  onMove,
  reframes,
  onFramed,
  places,
  draft,
  askNeighbor,
  onOpenNeighbor,
  focus,
  area,
  selectedId,
  onSelectPlace,
  origin,
  onVisibleArea,
}: CountryMapProps) {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const map = useCountryMap(containerRef, data, view, onReady, onFailed, onMove, reframes, onFramed)
  // A place being changed: its own pin leaves the map, for the turquoise one to drag.
  const editingId = placedDraft(draft.draft)?.editing?.id ?? null
  usePlacePins(
    map,
    editingId === null || places === null ? places : places.filter(({ id }) => id !== editingId),
    selectedId,
    onSelectPlace,
  )
  usePlaceShortcut(map, draft)
  usePlaceFocus(map, focus, area)
  const current = draft.draft
  const placing = placedDraft(current)
  const step = current?.step ?? null
  useDraftCamera(map, current)
  const pinElement = useDraftMarker(map, placing?.position ?? null, step === 'position', draft.move)
  usePointPick(map, origin.picking, origin.onPick)
  useVisibleArea(map, onVisibleArea)
  const originElement = useDraftMarker(map, origin.position, true, origin.onMove)

  return (
    <section aria-label={t('country.mapLabel', { name })} className="absolute inset-0">
      {/* Own element for the map: see the same comment in Globe.tsx. */}
      <div ref={containerRef} className="h-full w-full" />
      {draft.draft?.step === 'asking' && (
        <PlaceAskCard
          point={draft.draft.point}
          position={draft.draft.position}
          neighbor={askNeighbor}
          onAdd={draft.start}
          onOpenNeighbor={onOpenNeighbor}
          onClose={draft.cancel}
        />
      )}
      {placing !== null &&
        createPortal(
          <DraftPin
            category={placing.fields.category}
            mustDo={placing.fields.mustDo}
            visited={placing.editing?.visited ?? false}
            draggable={step === 'position'}
            enlarged={placing.editing !== undefined}
          />,
          pinElement,
        )}
      {origin.position !== null && createPortal(<OriginPin />, originElement)}
    </section>
  )
}

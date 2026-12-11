import { Check, type LucideIcon, Star } from 'lucide-react'
import type { GeoJSONSource, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl'
import { createElement, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

import { type MapLibreMap, mapPixelRatio } from '../lib/maplibre.ts'
import { categoryColor, PLACE_CATEGORIES, PLACE_ICON_COLOR } from '../lib/placeCategories.ts'
import { PLACE_ICONS } from '../lib/placeIcons.ts'
import { type PinLook, pinClickZoom, pinFeatures, pinLookOf } from '../lib/placePins.ts'
import type { Place, PlaceCategory } from '../models/place.ts'
import { placeOffset } from './useDraftCamera.ts'

const SOURCE = 'places'
const PINS_LAYER = 'places-pins'
/** The selected place, in a source of its own: never gathered in a round count, always above the others. */
const SELECTED_SOURCE = 'places-selected'
const SELECTED_LAYER = 'places-selected-pin'
/** How much bigger the selected pin is drawn. */
const SELECTED_SCALE = 1.5
/**
 * While a place is selected, the other pins and counts fade to this opacity: the selected one stands out, even over
 * its neighbors.
 */
const DIMMED_OPACITY = 0.45
/** How long they take to fade, or to come back, in milliseconds. */
const DIM_TRANSITION = { duration: 200, delay: 0 }
/** The selection's turquoise (index.css: --selection). */
const SELECTION_COLOR = '#2dd4bf'
const CLUSTERS_LAYER = 'places-clusters'
const CLUSTER_COUNT_LAYER = 'places-cluster-count'

/**
 * Pins gather in a round count only where they would overlap: within about a pin's width, measured at the zoom level
 * below (MapLibre groups per whole zoom level, so up to twice that apart until the next one). Past a neighborhood's
 * zoom, never: two places on the same street stay two pins.
 */
const CLUSTER_MAX_ZOOM = 14
const CLUSTER_RADIUS_PX = 24
/** One of OpenFreeMap's fonts: the map can only draw text in the fonts its style serves. */
const CLUSTER_FONT = 'Noto Sans Bold'

/** The pin's image, in CSS pixels: a drop, with room for its badges above and its shadow below. */
const PIN = {
  width: 48,
  height: 50,
  centerX: 24,
  centerY: 22,
  radius: 15,
  tipY: 46,
  iconSize: 16,
  badgeRadius: 8.5,
  badgeIconSize: 11,
  starX: 9,
  checkX: 39,
  badgeY: 9,
}
/** Where the drop's tip lies above the image's bottom: the tip, not the shadow, marks the place. */
const PIN_TIP_OFFSET = PIN.height - PIN.tipY
/** The paper (index.css: --card): MapLibre draws with raw colors. */
const PAPER = '#efe9dc'
const PIN_OUTLINE = 'rgb(13 15 19 / 0.55)'
const PIN_SHADOW = 'rgb(0 0 0 / 0.45)'

/** Icons drawn into the pins' images: each category's, the star and the visited check. */
type PinIcons = Record<PlaceCategory | 'star' | 'check', HTMLImageElement>

/**
 * Draws `places` on `map` as pins in MapLibre layers: a drop of its category's color and icon, a star for those to do
 * absolutely, a check once visited. Zoomed out, near pins gather in a round count, which zooms in when clicked. The
 * place `selectedId` stands out: turquoise, bigger, above the others, which fade. Clicking a pin gives its id to
 * `onSelect` and zooms onto it (closer, then back, when clicked again); clicking elsewhere on the map gives null.
 * Nothing until the map is set up; the pins follow `places`.
 */
export function usePlacePins(
  map: MapLibreMap | null,
  places: readonly Place[] | null,
  selectedId: string | null,
  onSelect: (id: string | null) => void,
): void {
  // Set once the icons are loaded and the layers added, for the map it was done on.
  const [readyMap, setReadyMap] = useState<MapLibreMap | null>(null)
  const onSelectRef = useRef(onSelect)
  useEffect(() => {
    onSelectRef.current = onSelect
  })

  useEffect(() => {
    if (map === null) {
      return
    }
    let cancelled = false
    void loadIcons()
      .then((icons) => {
        if (!cancelled) {
          addLayers(map, icons, (id) => onSelectRef.current(id))
          setReadyMap(map)
        }
      })
      .catch((error: unknown) => console.error('place pins failed to load', error))
    return () => {
      cancelled = true
    }
  }, [map])

  useEffect(() => {
    if (readyMap !== null && readyMap === map) {
      showPins(readyMap, places ?? [], selectedId)
    }
  }, [readyMap, map, places, selectedId])

  // The others fade behind a selected place, and come back once none is.
  useEffect(() => {
    if (readyMap === null || readyMap !== map) {
      return
    }
    const opacity = selectedId === null ? 1 : DIMMED_OPACITY
    readyMap.setPaintProperty(PINS_LAYER, 'icon-opacity', opacity)
    readyMap.setPaintProperty(CLUSTERS_LAYER, 'circle-opacity', opacity)
    readyMap.setPaintProperty(CLUSTERS_LAYER, 'circle-stroke-opacity', opacity)
    readyMap.setPaintProperty(CLUSTER_COUNT_LAYER, 'text-opacity', opacity)
  }, [readyMap, map, selectedId])
}

// The pins in their sources: the selected one in its own, the others gathered.
function showPins(map: MapLibreMap, places: readonly Place[], selected: string | null) {
  map.getSource<GeoJSONSource>(SOURCE)?.setData(pinFeatures(places.filter(({ id }) => id !== selected)))
  map.getSource<GeoJSONSource>(SELECTED_SOURCE)?.setData(
    pinFeatures(
      places.filter(({ id }) => id === selected),
      true,
    ),
  )
}

function addLayers(map: MapLibreMap, icons: PinIcons, onSelect: (id: string | null) => void) {
  // Each look's image is drawn when MapLibre first needs it: 28 looks, most never shown. Through the resolver, not the
  // styleimagemissing event: an image added from the event comes too late for the tile that asked, whose pins stay
  // missing until the next zoom level.
  map.setMissingStyleImageResolver((id) => {
    const look = pinLookOf(id)
    if (look !== null && !map.hasImage(id)) {
      const ratio = mapPixelRatio()
      map.addImage(id, drawPin(look, icons, ratio), { pixelRatio: ratio })
    }
  })
  map.addSource(SOURCE, {
    type: 'geojson',
    data: pinFeatures([]),
    cluster: true,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
    clusterRadius: CLUSTER_RADIUS_PX,
  })
  // Added last: above the mask and the labels, as the user's own places matter most.
  map.addLayer({
    id: CLUSTERS_LAYER,
    type: 'circle',
    source: SOURCE,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': PAPER,
      'circle-radius': ['step', ['get', 'point_count'], 15, 10, 18, 50, 22],
      'circle-stroke-color': PLACE_ICON_COLOR,
      'circle-stroke-width': 2,
      'circle-opacity-transition': DIM_TRANSITION,
      'circle-stroke-opacity-transition': DIM_TRANSITION,
    },
  })
  map.addLayer({
    id: CLUSTER_COUNT_LAYER,
    type: 'symbol',
    source: SOURCE,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': [CLUSTER_FONT],
      'text-size': 13,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': PLACE_ICON_COLOR, 'text-opacity-transition': DIM_TRANSITION },
  })
  map.addLayer({
    id: PINS_LAYER,
    type: 'symbol',
    source: SOURCE,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['get', 'image'],
      'icon-anchor': 'bottom',
      'icon-offset': [0, PIN_TIP_OFFSET],
      // Every pin shows, even close together: none must disappear from a library.
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'order'],
    },
    paint: { 'icon-opacity-transition': DIM_TRANSITION },
  })
  map.addSource(SELECTED_SOURCE, { type: 'geojson', data: pinFeatures([]) })
  map.addLayer({
    id: SELECTED_LAYER,
    type: 'symbol',
    source: SELECTED_SOURCE,
    layout: {
      'icon-image': ['get', 'image'],
      'icon-anchor': 'bottom',
      'icon-offset': [0, PIN_TIP_OFFSET * SELECTED_SCALE],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  })
  // One click, one target: a pin's image is a box larger than its drop (room for its badges), which may lie over a
  // round count nearby. A count's circle is hit exactly: it wins, then the selected pin, then the others.
  let lastPin: unknown = null
  map.on('click', (event: MapMouseEvent) => {
    const [cluster] = map.queryRenderedFeatures(event.point, { layers: [CLUSTERS_LAYER] })
    if (cluster !== undefined) {
      void zoomIntoCluster(map, cluster)
      return
    }
    const [pin] = map.queryRenderedFeatures(event.point, { layers: [SELECTED_LAYER, PINS_LAYER] })
    const id: unknown = pin?.properties.id
    if (pin === undefined || typeof id !== 'string') {
      lastPin = null
      onSelect(null)
      return
    }
    // The pin clicked last: clicking it again zooms closer, then back.
    zoomOntoPin(map, pin, id === lastPin)
    lastPin = id
    onSelect(id)
  })
  for (const layer of [CLUSTERS_LAYER, PINS_LAYER, SELECTED_LAYER]) {
    map.on('mouseenter', layer, () => {
      map.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', layer, () => {
      map.getCanvas().style.cursor = ''
    })
  }
}

// Centers the map on a clicked pin, close enough to see its streets; clicked `again`, closer or back (pinClickZoom).
function zoomOntoPin(map: MapLibreMap, feature: MapGeoJSONFeature, again: boolean) {
  if (feature.geometry.type === 'Point') {
    map.easeTo({
      center: feature.geometry.coordinates as [number, number],
      zoom: pinClickZoom(map.getZoom(), again, map.getMaxZoom()),
      offset: placeOffset(map.getContainer()),
    })
  }
}

async function zoomIntoCluster(map: MapLibreMap, feature: MapGeoJSONFeature) {
  const clusterId = feature.properties.cluster_id as number | undefined
  if (clusterId === undefined || feature.geometry.type !== 'Point') {
    return
  }
  const zoom = await map.getSource<GeoJSONSource>(SOURCE)?.getClusterExpansionZoom(clusterId)
  if (zoom !== undefined) {
    map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom })
  }
}

// The icons as images, from the same Lucide icons as the app: rendered once to SVG, then loaded.
async function loadIcons(): Promise<PinIcons> {
  // Rendered after the effect that asks for them: React refuses a synchronous render while it runs effects.
  await Promise.resolve()
  const entries = await Promise.all([
    ...PLACE_CATEGORIES.map(async ({ key }) => [key, await iconImage(PLACE_ICONS[key], 2.4)] as const),
    // Dark on its paper badge, neither in the ink nor yellow (decided with the mockup).
    ['star', await iconImage(Star, 2, PLACE_ICON_COLOR)] as const,
    ['check', await iconImage(Check, 3.2)] as const,
  ])
  return Object.fromEntries(entries) as PinIcons
}

// `filledWith`: the color filling the icon too, for the star; dark outlines otherwise.
function iconImage(icon: LucideIcon, strokeWidth: number, filledWith?: string): Promise<HTMLImageElement> {
  const holder = document.createElement('div')
  const root = createRoot(holder)
  flushSync(() =>
    root.render(
      createElement(icon, { color: filledWith ?? PLACE_ICON_COLOR, strokeWidth, fill: filledWith ?? 'none' }),
    ),
  )
  const markup = holder.innerHTML
  root.unmount()
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`pin icon ${icon.displayName ?? ''} failed to load`))
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  })
}

// The pin of a look, drawn at `ratio` device pixels per CSS pixel.
function drawPin(look: PinLook, icons: PinIcons, ratio: number): ImageData {
  const scale = look.selected ? SELECTED_SCALE : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(PIN.width * ratio * scale)
  canvas.height = Math.round(PIN.height * ratio * scale)
  const context = canvas.getContext('2d')
  if (context === null) {
    throw new Error('no 2D canvas for the pins')
  }
  context.scale(ratio * scale, ratio * scale)

  // The drop: a circle and the two lines from it to the tip, tangent to it.
  const { centerX, centerY, radius, tipY } = PIN
  const tangent = Math.acos(radius / (tipY - centerY))
  const down = Math.PI / 2
  context.beginPath()
  context.moveTo(centerX, tipY)
  context.arc(centerX, centerY, radius, down - tangent, down + tangent, true)
  context.closePath()
  context.save()
  context.shadowColor = PIN_SHADOW
  context.shadowBlur = 6
  context.shadowOffsetY = 2
  context.fillStyle = look.selected ? SELECTION_COLOR : categoryColor(look.category)
  context.fill()
  context.restore()
  context.lineWidth = 2
  context.strokeStyle = PIN_OUTLINE
  context.stroke()
  const half = PIN.iconSize / 2
  context.drawImage(icons[look.category], centerX - half, centerY - half, PIN.iconSize, PIN.iconSize)

  if (look.mustDo) {
    drawBadge(context, PIN.starX, icons.star)
  }
  if (look.visited) {
    drawBadge(context, PIN.checkX, icons.check)
  }
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

// A round paper badge at the top of the pin, with its icon.
function drawBadge(context: CanvasRenderingContext2D, x: number, icon: HTMLImageElement) {
  context.save()
  context.shadowColor = PIN_SHADOW
  context.shadowBlur = 3
  context.shadowOffsetY = 1
  context.beginPath()
  context.arc(x, PIN.badgeY, PIN.badgeRadius, 0, 2 * Math.PI)
  context.fillStyle = PAPER
  context.fill()
  context.restore()
  const half = PIN.badgeIconSize / 2
  context.drawImage(icon, x - half, PIN.badgeY - half, PIN.badgeIconSize, PIN.badgeIconSize)
}

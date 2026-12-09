import type { components } from './api.gen.ts'

/** A place of the user's library, from the places routes. */
export type Place = components['schemas']['Place']

/** Kind of a place, which sets the color and icon of its pin. */
export type PlaceCategory = components['schemas']['PlaceCategory']

import type { components } from './api.gen.ts'

/** A place of the user's library, from the places routes. */
export type Place = components['schemas']['Place']

/** Kind of a place, which sets the color and icon of its pin. */
export type PlaceCategory = components['schemas']['PlaceCategory']

/** What a new place is created with, before the API gives it an id. */
export type PlaceInput = components['schemas']['PlaceInput']

/** The fields of a place to change: only those given change. */
export type PlaceUpdate = components['schemas']['PlaceUpdate']

/** A place found in OpenStreetMap by the search, not saved yet. */
export type FoundPlace = components['schemas']['FoundPlace']

/** The approximate address of a point: no label when nothing is known there. */
export type PlaceAddress = components['schemas']['PlaceAddress']

/** The place of a Google Maps link, not saved yet: a dropped pin has no name. */
export type LinkedPlace = components['schemas']['LinkedPlace']

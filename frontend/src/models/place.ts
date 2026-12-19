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

/** The week of a place, Monday first, in its local time: each day lists its ranges, none when closed. */
export type PlaceHours = components['schemas']['PlaceHours']

/** A week of a place, Monday first: each day lists its ranges, none when closed. */
export type Week = components['schemas']['Week']

/** A week that holds from `fromMonth` to `toMonth` (1 to 12, both included; past December when `toMonth` is less). */
export type HoursSeason = components['schemas']['HoursSeason']

/** An opening range, "HH:MM" to "HH:MM"; one closing at or before its opening ends the next day. */
export type TimeRange = components['schemas']['TimeRange']

/** What OpenStreetMap tells of a place about to be added: website, phone, free entry, means of payment. */
export type OsmInfo = components['schemas']['OsmInfo']

/** A means of payment a place accepts. */
export type PaymentMethod = components['schemas']['PaymentMethod']

/** What is known of a place's opening hours: found, set by hand, missing or unreadable. */
export type HoursStatus = components['schemas']['HoursStatus']

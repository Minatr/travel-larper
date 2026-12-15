import { describe, expect, it } from 'vitest'

import { countryPath, countryPlaceOf, isTagPath, linkStateOver, readAuthLinkState } from './authLinkState.ts'

describe('readAuthLinkState', () => {
  it('keeps the known flags and a country whose map can open', () => {
    const state = { print: true, turn: true, over: { code: 'FR', territory: 'french-guiana' } }
    expect(readAuthLinkState(state)).toEqual(state)
  })

  it.each([
    ['nothing', null],
    ['a string', '/countries/FR'],
    ['flags that are not true', { print: 'yes', turn: 1 }],
    ['a country given as a path', { over: '/countries/FR' }],
    ['a code in lower case', { over: { code: 'fr', territory: null } }],
    ['a code with a path in it', { over: { code: '../admin', territory: null } }],
    ['a country without a map', { over: { code: 'AQ', territory: null } }],
  ])('drops what cannot be trusted: %s', (_, state) => {
    expect(readAuthLinkState(state)).toEqual({})
  })

  it('drops a territory the country does not have', () => {
    expect(readAuthLinkState({ over: { code: 'FR', territory: 'hawaii' } })).toEqual({
      over: { code: 'FR', territory: null },
    })
  })
})

describe('countryPlaceOf', () => {
  it('reads the country page of a URL, its code in upper case', () => {
    expect(countryPlaceOf('/countries/fr', '?territory=french-guiana')).toEqual({
      code: 'FR',
      territory: 'french-guiana',
    })
    expect(countryPlaceOf('/countries/FR', '')).toEqual({ code: 'FR', territory: null })
  })

  it('finds none on another page', () => {
    expect(countryPlaceOf('/login', '')).toBeNull()
    expect(countryPlaceOf('/countries/FR/notes', '')).toBeNull()
  })
})

describe('countryPath', () => {
  it('builds the URL of a country page from its parts', () => {
    expect(countryPath({ code: 'FR', territory: null })).toBe('/countries/FR')
    expect(countryPath({ code: 'FR', territory: 'french-guiana' })).toBe('/countries/FR?territory=french-guiana')
  })
})

describe('isTagPath', () => {
  it('tells the tags from the other pages', () => {
    expect(['/login', '/register', '/account'].map(isTagPath)).toEqual([true, true, true])
    expect(['/', '/countries/FR', '/admin'].map(isTagPath)).toEqual([false, false, false])
  })
})

describe('linkStateOver', () => {
  it('adds the country page to the state, when there is one', () => {
    expect(linkStateOver({ code: 'FR', territory: null }, { turn: true })).toEqual({
      turn: true,
      over: { code: 'FR', territory: null },
    })
    expect(linkStateOver(null, { turn: true })).toEqual({ turn: true })
  })
})

import { describe, expect, it } from 'vitest'

import { afterLogout, redirectQuery, safeRedirect } from './redirect.ts'

describe('safeRedirect', () => {
  it.each([
    ['/countries/FR', '/countries/FR'],
    ['/status?x=1', '/status?x=1'],
  ])('keeps the site path %s', (target, expected) => {
    expect(safeRedirect(target)).toBe(expected)
  })

  it.each([
    ['no target', null],
    ['an absolute URL', 'https://evil.example'],
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash URL', '/\\evil.example'],
    ['a relative path', 'countries/FR'],
    ['a javascript URL', 'javascript:alert(1)'],
  ])('goes home for %s', (_, target) => {
    expect(safeRedirect(target)).toBe('/')
  })
})

describe('redirectQuery', () => {
  it('brings the login page back to the page left, query included', () => {
    expect(redirectQuery('/countries/FR?territory=french-guiana')).toBe(
      '?redirect=%2Fcountries%2FFR%3Fterritory%3Dfrench-guiana',
    )
  })

  it('adds nothing from the home page', () => {
    expect(redirectQuery('/')).toBe('')
  })
})

describe('afterLogout', () => {
  it.each(['/admin', '/admin/api/wikivoyage', '/account', '/profile', '/profile/places'])(
    'goes back to the globe from %s, which needs an account',
    (path) => {
      expect(afterLogout(path)).toBe('/')
    },
  )

  it.each(['/', '/countries/FR', '/status', '/administration', '/profiles'])('stays on %s', (path) => {
    expect(afterLogout(path)).toBeNull()
  })
})

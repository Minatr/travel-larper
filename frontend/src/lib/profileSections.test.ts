import { describe, expect, it } from 'vitest'

import { profileTabIndex } from './profileSections.ts'

describe('profileTabIndex', () => {
  it.each([
    ['/profile', 0],
    ['/profile/', 0],
    ['/profile/places', 2],
    ['/profile/settings', 4],
    ['/profile/nowhere', -1],
    ['/countries/FR', -1],
  ])('finds the tab of %s', (path, index) => {
    expect(profileTabIndex(path)).toBe(index)
  })
})

/**
 * Runs before every test file of the `dom` project, the ones in a simulated browser (vite.config.ts, `test.projects`):
 * what they all need, written once. The `unit` tests, pure logic run in plain Node, go without it.
 */
// Adds readable assertions such as toBeInTheDocument() to expect().
import '@testing-library/jest-dom/vitest'

import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

import i18n from '../i18n/index.ts'

// jsdom draws nothing and has no WebGL: MapLibre is replaced by a stub that accepts the calls the globe and the country
// map make. Their rendering is checked by hand.
vi.mock('maplibre-gl', () => ({
  setWorkerUrl: () => {},
  LngLatBounds: class {},
  Marker: class {},
  MapLibreMap: class {
    on() {}
    once() {}
    remove() {}
    setFeatureState() {}
    touchZoomRotate = { disableRotation() {} }
    keyboard = { disableRotation() {} }
    getCanvas() {
      return document.createElement('canvas')
    }
    queryRenderedFeatures() {
      return []
    }
  },
}))

// jsdom has no matchMedia (used by the globe to detect hover support): answer "no" to every media query.
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) satisfies MediaQueryList

// jsdom has no ResizeObserver (the territory passes' row watches its size): nothing ever resizes there.
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// jsdom lays nothing out, so scrolls nothing (the form's questions scroll into sight): the call does nothing.
Element.prototype.scrollIntoView = () => {}

// The tests check the default language, whatever the machine's settings.
await i18n.changeLanguage('en')

// Unmounts what a test rendered, so the next one starts from an empty page (Testing Library does it on its own only
// when Vitest globals are enabled), and forgets what a test stored (a language, an address signed up with).
afterEach(async () => {
  cleanup()
  window.localStorage.clear()
  window.sessionStorage.clear()
  await i18n.changeLanguage('en')
})

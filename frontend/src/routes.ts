/**
 * Every page of the app and its URL. React Router reads this list: the entries in `children` are displayed inside
 * Layout, in its <Outlet />. A new page is one more entry in `children`, e.g.
 * `{ path: 'trips', Component: TripsPage }`.
 */
import { type ComponentType, createElement, lazy } from 'react'
import type { RouteObject } from 'react-router'

import { Layout } from './components/Layout.tsx'
import { RequireActiveAccount } from './components/RequireActiveAccount.tsx'
import { AccountPage } from './pages/AccountPage.tsx'
import { HealthPage } from './pages/HealthPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import {
  ProfileCountriesPage,
  ProfileOverviewPage,
  ProfilePlacesPage,
  ProfileSettingsPage,
  ProfileTripsPage,
} from './pages/ProfileSectionPages.tsx'
import { ProfilePage } from './pages/ProfilePage.tsx'
import { RegisterPage } from './pages/RegisterPage.tsx'

// Loaded on demand, each in its own file (Layout shows a note meanwhile): the globe with MapLibre, which the pages
// without a map do not need, and the admin panel, which only admins open.
const loadGlobe = () => import('./pages/GlobePage.tsx')
const loadAdmin = () => import('./pages/adminPages.ts')
const GlobePage = lazyPage(() => loadGlobe().then(({ GlobePage }) => GlobePage))
const AdminPage = lazyPage(() => loadAdmin().then(({ AdminPage }) => AdminPage))
const AdminOverviewPage = lazyPage(() => loadAdmin().then(({ AdminOverviewPage }) => AdminOverviewPage))
const AdminAccountsPage = lazyPage(() => loadAdmin().then(({ AdminAccountsPage }) => AdminAccountsPage))
const AdminApiPage = lazyPage(() => loadAdmin().then(({ AdminApiPage }) => AdminApiPage))
const AdminApiServicePage = lazyPage(() => loadAdmin().then(({ AdminApiServicePage }) => AdminApiServicePage))
const LAZY_PAGES = [GlobePage, AdminPage, AdminOverviewPage, AdminAccountsPage, AdminApiPage, AdminApiServicePage]

/** A page loaded on demand, and the way to load it beforehand. */
type LazyPage = ComponentType & { preload: () => Promise<void> }

/**
 * A page loaded the first time it shows, as React's `lazy`; once loaded (or preloaded), drawn at once, without
 * waiting a turn as `lazy` does.
 */
function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let loaded: ComponentType | null = null
  const preload = async () => {
    loaded ??= await load()
  }
  const Lazy = lazy(async () => {
    await preload()
    return { default: loaded ?? (await load()) }
  })
  const Page = () => createElement(loaded ?? Lazy)
  return Object.assign(Page, { preload })
}

/**
 * Loads every page loaded on demand. The tests mounting these routes do it first (`beforeAll(preloadPages)`), so that
 * they find the pages drawn at once, however long the machine takes to load them.
 */
export async function preloadPages() {
  await Promise.all(LAZY_PAGES.map((page) => page.preload()))
}

/**
 * Kept apart from main.tsx so the tests mount the very same routes in a memory router. `Component: X` rather than
 * `element: <X />` keeps this file free of JSX.
 */
export const routes: RouteObject[] = [
  {
    Component: Layout,
    children: [
      // The globe at `/`; above it, a country page, and tags over them (login, sign-up, account).
      {
        path: '',
        Component: GlobePage,
        children: [
          // Nothing here: GlobePage draws the country page itself, so that it stays under a tag (useShownCountry).
          // `null` rather than no element, which React Router warns about.
          { path: 'countries/:code', element: null },
          { path: 'login', Component: LoginPage },
          { path: 'register', Component: RegisterPage },
          { path: 'account', Component: AccountPage },
        ],
      },
      { path: 'status', Component: HealthPage },
      // The pages of an active account: a visitor is sent to log in, an inactive account to the page telling why.
      {
        Component: RequireActiveAccount,
        children: [
          {
            path: 'profile',
            Component: ProfilePage,
            children: [
              { index: true, Component: ProfileOverviewPage },
              { path: 'trips', Component: ProfileTripsPage },
              { path: 'places', Component: ProfilePlacesPage },
              { path: 'countries', Component: ProfileCountriesPage },
              { path: 'settings', Component: ProfileSettingsPage },
            ],
          },
        ],
      },
      // The admin panel's frame, and its sections inside.
      {
        path: 'admin',
        Component: AdminPage,
        children: [
          { index: true, Component: AdminOverviewPage },
          { path: 'accounts', Component: AdminAccountsPage },
          { path: 'api', Component: AdminApiPage },
          { path: 'api/:service', Component: AdminApiServicePage },
        ],
      },
      // `*`: any URL no other route matches.
      { path: '*', Component: NotFoundPage },
    ],
  },
]

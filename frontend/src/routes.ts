/**
 * Every page of the app and its URL. React Router reads this list: the entries in `children` are displayed inside
 * Layout, in its <Outlet />. A new page is one more entry in `children`, e.g.
 * `{ path: 'trips', Component: TripsPage }`.
 */
import type { RouteObject } from 'react-router'

import { Layout } from './components/Layout.tsx'
import { AccountPage } from './pages/AccountPage.tsx'
import { AdminAccountsPage } from './pages/AdminAccountsPage.tsx'
import { AdminApiPage } from './pages/AdminApiPage.tsx'
import { AdminApiServicePage } from './pages/AdminApiServicePage.tsx'
import { AdminOverviewPage } from './pages/AdminOverviewPage.tsx'
import { AdminPage } from './pages/AdminPage.tsx'
import { GlobePage } from './pages/GlobePage.tsx'
import { HealthPage } from './pages/HealthPage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { RegisterPage } from './pages/RegisterPage.tsx'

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

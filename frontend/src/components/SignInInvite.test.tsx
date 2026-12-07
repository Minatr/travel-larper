import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'

import { SignInInvite } from './SignInInvite.tsx'

// Shows the state the link brought, to check it.
function LinkState() {
  const { pathname, search, state } = useLocation()
  return <pre>{JSON.stringify({ to: pathname + search, state })}</pre>
}

function renderOnCountryPage() {
  const router = createMemoryRouter(
    [
      { path: '/countries/:code', element: <SignInInvite message="Log in to keep notes." /> },
      { path: '*', element: <LinkState /> },
    ],
    { initialEntries: ['/countries/FR?territory=french-guiana'] },
  )
  render(<RouterProvider router={router} />)
}

describe('SignInInvite', () => {
  it.each([
    ['Log in', '/login'],
    ['Create one', '/register'],
  ])('opens "%s" printed over the country page, and comes back to it', (name, path) => {
    renderOnCountryPage()

    fireEvent.click(screen.getByRole('link', { name }))

    expect(JSON.parse(screen.getByText(/"to"/).textContent ?? '')).toEqual({
      to: `${path}?redirect=%2Fcountries%2FFR%3Fterritory%3Dfrench-guiana`,
      state: { print: true, over: { code: 'FR', territory: 'french-guiana' } },
    })
  })
})

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PageLoading } from './PageLoading.tsx'

describe('PageLoading', () => {
  it('says the page is loading', () => {
    render(<PageLoading />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  })
})

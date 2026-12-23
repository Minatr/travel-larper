import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { StorageGauge } from './StorageGauge.tsx'

describe('StorageGauge', () => {
  it('shows the space used against the limit', () => {
    render(<StorageGauge used={1_250_000} limit={9_000_000_000} />)

    expect(screen.getByRole('meter', { name: 'Storage' })).toHaveAttribute('aria-valuetext', '1.3 MB of 9 GB')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it.each([
    [7_500_000_000, 'Nearly full'],
    [9_000_000_000, 'Full: new photos are refused.'],
  ])('warns at %d bytes of 9 GB', (used, warning) => {
    render(<StorageGauge used={used} limit={9_000_000_000} />)

    expect(screen.getByRole('status')).toHaveTextContent(warning)
  })
})

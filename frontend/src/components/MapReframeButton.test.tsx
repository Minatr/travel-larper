import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { MapReframeButton } from './MapReframeButton.tsx'

describe('MapReframeButton', () => {
  it('says what it frames, and asks for it', () => {
    const onReframe = vi.fn()

    render(<MapReframeButton name="France" onReframe={onReframe} />)
    fireEvent.click(screen.getByRole('button', { name: 'Frame all of France again' }))

    expect(onReframe).toHaveBeenCalledOnce()
    expect(screen.getByRole('button')).toHaveTextContent('Reframe')
  })
})

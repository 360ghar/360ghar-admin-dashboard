import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ErrorState } from '../error-state'

describe('ErrorState', () => {
  it('keeps the page size by default and calls onRetry', () => {
    const onRetry = vi.fn()
    render(<ErrorState title="Could not load" description="Try again later." onRetry={onRetry} />)
    const alert = screen.getByRole('alert')
    expect(alert.firstElementChild).toHaveClass('p-12')
    expect(screen.getByRole('heading', { name: 'Could not load' })).toHaveClass('text-lg')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('is smaller with size sm, for popovers and notices above cached data', () => {
    render(<ErrorState size="sm" title="Could not search users" error={{ status: 500 }} onRetry={() => undefined} retryLabel="Search again" />)
    const alert = screen.getByRole('alert')
    expect(alert.firstElementChild).toHaveClass('p-6')
    expect(alert.firstElementChild).not.toHaveClass('p-12')
    expect(screen.getByRole('heading', { name: 'Could not search users' })).toHaveClass('text-base')
    expect(screen.getByRole('button', { name: 'Search again' })).toBeInTheDocument()
  })
})

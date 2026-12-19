import { act, render } from '@testing-library/react'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import CountUp from '@/components/reactbits/CountUp'

/** Every observed element comes into view after the observe call, so CountUp starts its count. */
class InViewObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    setTimeout(() => {
      this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
    }, 0)
  }
  unobserve() {}
  disconnect() {}
  takeRecords() { return [] }
}

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', InViewObserver)
  // Motion on: no reduced-motion preference.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})

afterAll(() => {
  vi.unstubAllGlobals()
})

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

it('shows a new value at once while the spring of the first count still runs', async () => {
  const { container, rerender } = render(<CountUp to={155} duration={1.2} />)
  // The count has started when the text moves away from 0. The spring needs some seconds to stop.
  await vi.waitFor(() => expect(Number(container.textContent)).toBeGreaterThan(0), { timeout: 2000 })

  rerender(<CountUp to={200} duration={1.2} />)
  // Some frames later the text still shows the new value, not a frame of the first count.
  await wait(300)
  expect(container.textContent).toBe('200')
})

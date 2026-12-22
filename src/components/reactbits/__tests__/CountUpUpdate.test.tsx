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
  expect(container.textContent).toBe('200')
  // Some frames later the text still shows the new value, not a frame of the first count.
  await wait(300)
  expect(container.textContent).toBe('200')
})

it('shows the new end value of a count down at once', async () => {
  // A count down starts at `to` and ends at `from`.
  const { container, rerender } = render(<CountUp from={50} to={155} direction="down" duration={1.2} />)
  await vi.waitFor(() => expect(Number(container.textContent)).toBeLessThan(155), { timeout: 2000 })

  rerender(<CountUp from={20} to={155} direction="down" duration={1.2} />)
  expect(container.textContent).toBe('20')
  await wait(300)
  expect(container.textContent).toBe('20')
})

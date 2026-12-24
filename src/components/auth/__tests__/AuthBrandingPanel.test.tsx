import { act, cleanup, render, screen } from '@testing-library/react'
import { AuthBrandingPanel } from '../AuthBrandingPanel'

vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))
vi.mock('@/components/reactbits/Beams', () => ({ default: () => <div data-testid="beams" /> }))
vi.mock('@/components/reactbits/SplitText', () => ({ default: ({ text }: { text: string }) => <h1>{text}</h1> }))
vi.mock('@/components/reactbits/ShinyText', () => ({ default: ({ text }: { text: string }) => <p>{text}</p> }))
vi.mock('@/components/reactbits/FadeContent', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

let desktop = true
let runIdle: (() => void) | undefined

beforeEach(() => {
  runIdle = undefined
  vi.stubGlobal('matchMedia', () => ({ matches: desktop, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => { runIdle = callback; return 1 })
  vi.stubGlobal('cancelIdleCallback', () => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never)
})

afterEach(() => {
  cleanup() // unmounting cancels the idle callback, so it needs the stubs
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const renderPanel = async () => {
  render(<AuthBrandingPanel title="Title" subtitle="Subtitle" features={[]} />)
  await act(async () => { await vi.dynamicImportSettled() })
}

describe('AuthBrandingPanel animation', () => {
  it('starts only when the browser is idle after the form is on screen', async () => {
    desktop = true
    await renderPanel()
    expect(screen.queryByTestId('beams')).not.toBeInTheDocument()
    await act(async () => { runIdle?.(); await vi.dynamicImportSettled() })
    expect(await screen.findByTestId('beams')).toBeInTheDocument()
  })

  it('is never loaded on small screens, where the panel is hidden', async () => {
    desktop = false
    await renderPanel()
    await act(async () => { runIdle?.(); await vi.dynamicImportSettled() })
    expect(screen.queryByTestId('beams')).not.toBeInTheDocument()
  })
})

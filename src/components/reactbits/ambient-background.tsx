import { lazy, Suspense, useEffect, useState } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'

/**
 * ReactBits canvas background, loaded lazily so the WebGL/three.js payload
 * only ships to the few surfaces that use it (auth screens).
 * Reduced-motion users get a static gradient instead of a running canvas.
 */
const Beams = lazy(() => import('./Beams'))

const FALLBACK_GRADIENT =
  'linear-gradient(180deg, hsl(218 77% 62% / 0.14), transparent 45%), radial-gradient(60% 80% at 50% 100%, hsl(240 12% 20%), transparent 70%)'

export interface AmbientBackgroundProps {
  className?: string
}

// WebGL is required by the three.js canvas; without it the lazy component
// crashes on mount, so the static gradient stays when it is unavailable.
function supportsWebgl() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function AmbientBackground({ className }: AmbientBackgroundProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  // The canvas code is large: fetch it once the page is on screen and the main
  // thread is free, so it never delays the form beside it.
  const [canStart, setCanStart] = useState(false)
  useEffect(() => {
    if (prefersReducedMotion) return
    const start = () => setCanStart(supportsWebgl())
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback !== 'function') {
      const timer = setTimeout(start, 500)
      return () => clearTimeout(timer)
    }
    const handle = window.requestIdleCallback(start)
    return () => window.cancelIdleCallback(handle)
  }, [prefersReducedMotion])

  if (prefersReducedMotion || !canStart) {
    return <div aria-hidden className={cn('h-full w-full', className)} style={{ background: FALLBACK_GRADIENT }} />
  }

  return (
    <div aria-hidden className={cn('pointer-events-none h-full w-full', className)}>
      <Suspense
        fallback={
          <div className="h-full w-full" style={{ background: FALLBACK_GRADIENT }} />
        }
      >
        <Beams />
      </Suspense>
    </div>
  )
}

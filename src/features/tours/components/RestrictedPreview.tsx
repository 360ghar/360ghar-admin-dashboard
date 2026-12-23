import { LayoutInspection } from './LayoutInspection'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAppSelector } from '@/hooks/redux'
import { API_BASE_URL } from '@/lib/config'
import type { components } from '@/lib/api/schema.gen'
import { useGetTourPreviewQuery } from '../api/toursAdminApi'

const ModelCanvas = lazy(() => import('./ModelCanvas'))
type World = components['schemas']['PublicTourWorld']
type Asset = { title: string; url?: string | null; world?: World; floor?: components['schemas']['PublicPlanModel'] }
type ReviewProps = { id: string; onComplete?: (review: string | null) => void }

/** Keep binaries out of Redux. Reject unknown origins, redirects and oversized responses. */
export async function fetchProtectedAsset(id: string, asset: Asset, token: string, signal: AbortSignal) {
  const resource = asset.url?.split('/preview/media/')[1]
  if (!token || !resource || !/^[a-f0-9]{32}$/.test(resource)) throw Error('No protected media')
  const endpoint = API_BASE_URL.replace(/\/$/, '') + '/admin/tours/' + encodeURIComponent(id) + '/preview/media/' + resource
  const response = await fetch(endpoint, {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
  })
  const size = Number(response.headers.get('content-length'))
  const mime = response.headers.get('content-type')?.split(';')[0] ?? ''
  if (!response.ok || !Number.isSafeInteger(size) || size <= 0 || size > (asset.world ? 512 : 96) * 1024 ** 2 ||
    (!asset.world && !/^image\/(jpeg|png|avif|webp)$/.test(mime))) {
    await response.body?.cancel()
    throw Error('Invalid protected media')
  }
  const blob = await response.blob()
  if (blob.size !== size) throw Error('Incomplete media')
  return blob
}

function Inspection({ id, asset, onRead }: { id: string; asset: Asset; onRead: () => void }) {
  const token = useAppSelector(state => state.auth.token)
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const source = asset.url
  const world = asset.world
  useEffect(() => {
    const cancel = new AbortController()
    let location: string | undefined
    void fetchProtectedAsset(id, { url: source, title: '', world }, token ?? '', cancel.signal)
      .then(blob => {
        if (cancel.signal.aborted) return
        location = URL.createObjectURL(blob)
        setUrl(location)
      })
      .catch(() => { if (!cancel.signal.aborted) setFailed(true) })
    return () => {
      cancel.abort()
      if (location) URL.revokeObjectURL(location)
    }
  }, [id, source, token, world])
  const model = useMemo(() => url && world ? { ...world, url } : null, [url, world])
  if (!token || failed) return <p role="alert">This protected item could not be loaded. Refresh the review.</p>
  if (!url) return <p role="status">Loading protected item…</p>
  return <>
    {model ? <div className="relative h-72 w-full">
      <Suspense fallback="Opening model…"><ModelCanvas world={model} onReady={setLoaded} /></Suspense>
    </div> : <img src={url} alt="Panorama for moderation" className="w-full rounded object-contain"
      onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
    <Button type="button" variant="outline" disabled={!loaded} onClick={onRead}>Mark reviewed</Button>
  </>
}

function ReviewItems({ id, assets, revision, onComplete }: ReviewProps & { assets: Asset[]; revision: string }) {
  const [index, setIndex] = useState(0)
  const [seen, setSeen] = useState<Set<number>>(() => new Set())
  const asset = assets[index]
  if (!asset) return <p>No protected media to review.</p>
  const mark = () => {
    const next = new Set(seen).add(index)
    setSeen(next)
    const remaining = assets.findIndex((_asset, i) => !next.has(i))
    if (remaining < 0) onComplete?.(revision)
    else setIndex(remaining)
  }
  return <div className="space-y-2">
    <select aria-label="Review scene" className="max-w-full rounded border bg-background p-2" value={index}
      onChange={event => setIndex(Number(event.target.value))}>
      {assets.map((item, i) => <option key={i} value={i}>{seen.has(i) ? '✓ ' : ''}{item.title}</option>)}
    </select>
    <p>{seen.size} of {assets.length} reviewed</p>
    {asset.floor ? <LayoutInspection key={index} floor={asset.floor} onRead={mark} /> :
      <Inspection key={index} id={id} asset={asset} onRead={mark} />}
  </div>
}

export function Review({ id, onComplete }: ReviewProps) {
  const { currentData, error, isFetching, requestId } = useGetTourPreviewQuery(id)
  const session = useAppSelector(state => state.auth.sessionVersion)
  if (error) return <p>Preview unavailable. Check access and refresh the queue.</p>
  if (!currentData || isFetching) return <p role="status">Loading preview…</p>
  const assets: Asset[] = []
  for (const scene of currentData.scenes ?? []) {
    const title = scene.title || 'Panorama'
    assets.push({ title, url: scene.image_url })
    for (const variant of scene.assets?.variants ?? []) {
      assets.push({ title: title + ' · ' + variant.label, url: variant.url })
    }
  }
  for (const world of currentData.worlds ?? []) {
    assets.push({ title: world.kind + ' · ' + world.format + ' · ' + world.provenance, url: world.url, world })
  }
  for (const floor of currentData.plan_models ?? []) {
    if (floor.rooms.length || floor.walls.length) assets.push({ title: 'Floor ' + floor.floor_index + ' · layout', floor })
  }
  const revision = [currentData.review_revision, requestId, session].join('/')
  return <ReviewItems key={revision} revision={revision} id={id} assets={assets} onComplete={onComplete} />
}

export function RestrictedPreview({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  return <section className={open ? 'w-full space-y-3' : ''}>
    <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? 'Close preview' : 'Review privately'}
    </Button>
    {open && <Review key={id} id={id} />}
  </section>
}

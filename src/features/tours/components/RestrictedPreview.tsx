import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { LoadingState } from '@/components/ui/loading-state'
import { useAppDispatch, useAppSelector } from '@/hooks/redux'
import type { components } from '@/lib/api/schema.gen'
import { toursAdminApi, useGetTourPreviewQuery } from '../api/toursAdminApi'
import { LayoutInspection } from './LayoutInspection'

const ModelCanvas = lazy(() => import('./ModelCanvas'))
type World = components['schemas']['PublicTourWorld']
type Asset = {
  title: string
  url?: string | null
  world?: World
  floor?: components['schemas']['PublicPlanModel']
  floorImage?: boolean
}
type ReviewProps = { id: string; onComplete?: (review: string | null) => void }
type InspectionProps = { id: string; asset: Asset; onRead: () => void }

const isPoint = (point: unknown) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)

// Match app/services/tour_ai/metric_plan.py in the backend.
const MIN_ROOM_AREA_M2 = 0.1
const MIN_WALL_LENGTH_M = 0.01
const OPENING_TOLERANCE_M = 0.001

function hasRoomArea(polygon: [number, number][]) {
  if (!Array.isArray(polygon) || polygon.length < 3 || !polygon.every(isPoint)) return false
  // Sum signed triangle areas relative to the first vertex. Translation
  // reduces rounding error for small rooms far from the plan origin.
  const [x, z] = polygon[0]
  let twiceArea = 0
  for (let i = 1; i < polygon.length - 1; i++) {
    const a = (polygon[i][0] - x) * (polygon[i + 1][1] - z)
    const b = (polygon[i][1] - z) * (polygon[i + 1][0] - x)
    twiceArea += a - b
  }
  return Number.isFinite(twiceArea) && Math.abs(twiceArea) / 2 >= MIN_ROOM_AREA_M2
}

// Empty arrays are valid. Missing arrays or geometry the preview would skip
// must never turn into an acknowledgement of an empty floor.
function canInspectLayout(floor: components['schemas']['PublicPlanModel']) {
  if (!floor || !Number.isInteger(floor.floor_index) || typeof floor.verified !== 'boolean' ||
    !Array.isArray(floor.rooms) || !Array.isArray(floor.walls) ||
    (floor.openings !== undefined && !Array.isArray(floor.openings)) ||
    (floor.furniture != null && !Array.isArray(floor.furniture))) return false
  if (!floor.rooms.every(room => hasRoomArea(room?.polygon))) return false
  const lengths = new Map<string, number>()
  for (const wall of floor.walls) {
    if (!isPoint(wall?.a) || !isPoint(wall?.b)) return false
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
    if (!Number.isFinite(length) || length < MIN_WALL_LENGTH_M) return false
    if (wall.thickness_m !== undefined && (!Number.isFinite(wall.thickness_m) || wall.thickness_m <= 0)) return false
    // Anonymous walls can be drawn but cannot be referenced by an opening.
    if (wall.id == null) continue
    if (typeof wall.id !== 'string' || !wall.id || lengths.has(wall.id)) return false
    lengths.set(wall.id, length)
  }
  return (floor.openings ?? []).every(opening => {
    const length = lengths.get(opening?.wall_id)
    return length !== undefined && Number.isFinite(opening.offset_m) && opening.offset_m >= 0 &&
      Number.isFinite(opening.width_m) && opening.width_m > 0 &&
      opening.offset_m + opening.width_m <= length + OPENING_TOLERANCE_M
  }) && (floor.furniture ?? []).every(item =>
    item && [item.x, item.z, item.width_m, item.depth_m, item.yaw_deg ?? 0].every(Number.isFinite) &&
    item.width_m > 0 && item.depth_m > 0)
}

/** One local preview per attempt. No binary or object URL enters the Redux cache. */
function MediaAttempt({ id, asset, onRead, onFailure }: InspectionProps & { onFailure: (reason?: 'limit') => void }) {
  const dispatch = useAppDispatch()
  const [url, setUrl] = useState<string>()
  const [loaded, setLoaded] = useState(false)
  const { url: source, world } = asset

  useEffect(() => {
    let active = true
    let location: string | undefined
    const task = dispatch(toursAdminApi.endpoints.inspectTourMedia.initiate({
      tourId: id,
      source,
      model: Boolean(world),
      receive: blob => {
        if (!active) return
        location = URL.createObjectURL(blob)
        setUrl(location)
      },
    }, { track: false }))
    void task.unwrap().catch(() => { if (active) onFailure() })
    return () => {
      active = false
      task.abort()
      if (location) URL.revokeObjectURL(location)
    }
  }, [dispatch, id, source, world, onFailure])

  const model = useMemo(() => url && world ? { ...world, url } : null, [url, world])
  const onReady = useCallback((ready: boolean, reason?: 'limit') => {
    setLoaded(ready)
    if (!ready) onFailure(reason)
  }, [onFailure])
  if (!url) return <LoadingState type="spinner" text="Loading protected item…" />
  return <>
    {model ? <div className="relative h-72 w-full">
      <Suspense fallback={<LoadingState type="spinner" text="Opening model…" />}>
        <ModelCanvas world={model} onReady={onReady} />
      </Suspense>
    </div> : <img src={url} alt={asset.floorImage ? 'Floor plan for moderation' : 'Panorama for moderation'}
      className="w-full rounded object-contain" onLoad={() => setLoaded(true)} onError={() => onFailure()} />}
    <Button type="button" variant="outline" disabled={!loaded} onClick={onRead}>Mark reviewed</Button>
  </>
}

function Inspection({ onInvalid, ...props }: InspectionProps & { onInvalid: () => void }) {
  const token = useAppSelector(state => state.auth.token)
  const previous = useRef(token)
  const [failed, setFailed] = useState<false | 'load' | 'limit'>(false)
  const fail = useCallback((reason?: 'limit') => setFailed(reason ?? 'load'), [])
  // A refresh in flight is already retried by the base query. Only a previously
  // failed item should start a new attempt when credentials rotate later.
  useEffect(() => {
    if (previous.current !== token) setFailed(false)
    previous.current = token
  }, [token])
  useEffect(() => {
    if (failed || !token) onInvalid()
  }, [failed, token, onInvalid])
  if (!token) return <ErrorState size="sm" title="Preview unavailable" description="Sign in to inspect this item." />
  if (failed === 'limit') return <ErrorState size="sm" title="WebGL required"
    description="This model exceeds the CPU preview limit. Use a WebGL device to inspect it." />
  if (failed) return <ErrorState size="sm" title="Protected item unavailable"
    description="The item could not be loaded." onRetry={() => setFailed(false)} />
  return <MediaAttempt {...props} onFailure={fail} />
}

function ReviewItems({ id, assets, revision, onComplete }: ReviewProps & { assets: Asset[]; revision: string }) {
  const [index, setIndex] = useState(0)
  const [seen, setSeen] = useState<Set<number>>(() => new Set())
  const invalidate = useCallback(() => {
    if (!seen.has(index)) return
    const next = new Set(seen)
    next.delete(index)
    setSeen(next)
    onComplete?.(null)
  }, [index, seen, onComplete])
  const asset = assets[index]
  if (!asset) return <div className="space-y-2">
    <EmptyState size="sm" title="No protected media to review"
      description="Check the tour details before confirming this revision has no media." />
    {onComplete && <Button type="button" variant="outline" onClick={() => onComplete(revision)}>
      Confirm no media
    </Button>}
  </div>
  const mark = () => {
    const next = new Set(seen).add(index)
    setSeen(next)
    const remaining = assets.findIndex((_asset, i) => !next.has(i))
    if (remaining < 0) onComplete?.(revision)
    else setIndex(remaining)
  }
  return <div className="space-y-2">
    <select aria-label="Review scene" className="max-w-full rounded border bg-background p-2" value={index}
      onChange={event => {
        const next = Number(event.target.value)
        if (seen.has(next)) {
          const remaining = new Set(seen)
          remaining.delete(next)
          setSeen(remaining)
          onComplete?.(null)
        }
        setIndex(next)
      }}>
      {assets.map((item, i) => <option key={i} value={i}>{seen.has(i) ? '✓ ' : ''}{item.title}</option>)}
    </select>
    <p>{seen.size} of {assets.length} reviewed</p>
    {asset.floor ? <LayoutInspection key={index} floor={asset.floor} onRead={mark} /> :
      <Inspection key={index + ':' + asset.url} id={id} asset={asset} onRead={mark} onInvalid={invalidate} />}
  </div>
}

export function Review({ id, onComplete }: ReviewProps) {
  const { currentData, error, isFetching, requestId, refetch } = useGetTourPreviewQuery(id)
  const session = useAppSelector(state => state.auth.sessionVersion)
  if (error) return <ErrorState size="sm" title="Preview unavailable" error={error} onRetry={() => { void refetch() }} />
  if (!currentData || isFetching) return <LoadingState type="spinner" text="Loading preview…" />
  // The preview schema permits omission only when the count confirms no scenes.
  const scenes = currentData.scenes === undefined && currentData.scene_count === 0 ? [] : currentData.scenes
  if (!Array.isArray(scenes) ||
    (currentData.scene_count != null && currentData.scene_count !== scenes.length)) {
    return <ErrorState size="sm" title="Incomplete review" description="Refresh the preview to check the missing scenes."
      onRetry={() => { void refetch() }} />
  }
  const assets: Asset[] = []
  for (const scene of scenes) {
    const title = scene.title || 'Panorama'
    assets.push({ title, url: scene.image_url })
    for (const variant of scene.assets?.variants ?? []) {
      assets.push({ title: title + ' · ' + variant.label, url: variant.url })
    }
  }
  for (const world of currentData.worlds ?? []) {
    assets.push({ title: world.kind + ' · ' + world.format + ' · ' + world.provenance, url: world.url, world })
  }
  for (const plan of currentData.floor_plans ?? []) {
    assets.push({ title: 'Floor plan · ' + (plan.name || plan.floor_number), url: plan.image_url, floorImage: true })
  }
  const { plan_models: layouts = [] } = currentData
  if (!Array.isArray(layouts) || !layouts.every(canInspectLayout)) {
    return <ErrorState size="sm" title="Incomplete review" description="Refresh the preview to check the missing layout data."
      onRetry={() => { void refetch() }} />
  }
  for (const floor of layouts) {
    assets.push({ title: 'Floor ' + floor.floor_index + ' · layout', floor })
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

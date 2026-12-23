import type { components } from '@/lib/api/schema.gen'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

type Floor = components['schemas']['PublicPlanModel']

// Only display the projection attached to this moderation revision. Never request
// an owner's editable model or use a public share link to review hidden media.
export function LayoutInspection({ floor, onRead }: { floor: Floor; onRead: () => void }) {
  const points = [...floor.rooms.flatMap(room => room.polygon), ...floor.walls.flatMap(w => [w.a, w.b])]
  for (const item of floor.furniture ?? []) {
    const angle = (item.yaw_deg ?? 0) * Math.PI / 180
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle))
    // Axis-aligned bounds of the four corners after the SVG rotation.
    const dx = (item.width_m * c + item.depth_m * s) / 2
    const dz = (item.width_m * s + item.depth_m * c) / 2
    points.push([item.x - dx, item.z - dz], [item.x + dx, item.z + dz])
  }
  const xs = points.map(([x]) => x)
  const ys = points.map(([, z]) => -z)
  if (!points.length) return <section className="space-y-2">
    <EmptyState size="sm" title={`Floor ${floor.floor_index} has no layout geometry`}
      description="This preview contains no rooms, walls, openings or furniture for this floor." />
    <Button type="button" variant="outline" onClick={onRead}>Confirm empty layout</Button>
  </section>
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  const walls = new Map(floor.walls.map(w => [w.id, w]))
  return <section className="space-y-2">
    <p>{floor.verified ? 'Confirmed' : 'Estimated'} · Floor {floor.floor_index} · {floor.rooms.length} rooms</p>
    <svg className="h-72 w-full rounded bg-slate-50" role="img" aria-label="Floor layout for moderation"
      viewBox={[x - 0.5, y - 0.5, Math.max(...xs) - x + 1, Math.max(...ys) - y + 1].join(' ')}>
      {floor.rooms.map(room => <polygon key={room.id} fill="#e2e8f0" stroke="#94a3b8" strokeWidth={0.04}
        points={room.polygon.map(([px, pz]) => px + ',' + -pz).join(' ')} />)}
      {floor.walls.map((w, index) => <line key={w.id == null ? 'index:' + index : 'wall:' + w.id} x1={w.a[0]} y1={-w.a[1]} x2={w.b[0]} y2={-w.b[1]}
        stroke="#334155" strokeWidth={w.thickness_m ?? 0.1} />)}
      {floor.openings?.map(o => {
        const wall = walls.get(o.wall_id)
        if (!wall) return null
        const dx = wall.b[0] - wall.a[0]
        const dz = wall.b[1] - wall.a[1]
        const length = Math.hypot(dx, dz)
        if (!length) return null
        const a = o.offset_m / length
        const b = (o.offset_m + o.width_m) / length
        return <line key={o.id} x1={wall.a[0] + dx * a} y1={-wall.a[1] - dz * a}
          x2={wall.a[0] + dx * b} y2={-wall.a[1] - dz * b}
          stroke={o.kind === 'window' ? '#2563eb' : '#0d9488'} strokeWidth={Math.max(wall.thickness_m ?? 0, 0.16)} />
      })}
      {floor.furniture?.map(f => <rect key={f.id} width={f.width_m} height={f.depth_m} rx={0.04} fill="#c2410c"
        transform={`translate(${f.x} ${-f.z}) rotate(${f.yaw_deg ?? 0})`} x={-f.width_m / 2} y={-f.depth_m / 2}>
        <title>{f.kind}</title>
      </rect>)}
    </svg>
    <p className="text-sm">Green passages · Blue windows · Orange furniture</p>
    <p className="text-sm">{floor.openings?.length ?? 0} openings · {floor.furniture?.length ?? 0} furniture items</p>
    <Button type="button" variant="outline" onClick={onRead}>Mark reviewed</Button>
  </section>
}

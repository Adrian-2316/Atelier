import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { centre, roomAt } from '../shared/plan.ts'
import { buildHouse } from '../web/src/gl/house.ts'
import type { Look } from '../web/src/gl/house.ts'
import type { Vec3 } from '../web/src/gl/math.ts'
import { View } from '../web/src/gl/view.ts'
import { ends, floorOf, sideOf } from './geometry.ts'
import type { Draft } from './geometry.ts'

const rgb = (hex: string): Vec3 => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3
const LOOK: Look = {
  floor: rgb('#e9edeb'), floorSelected: rgb('#b5d3ca'), wall: rgb('#f7f9f8'), cut: rgb('#223638'), slab: rgb('#c4cfcc'), glass: rgb('#8fb9cc'),
  floors: { living: rgb('#eee3d2'), kitchen: rgb('#e2e8d8'), bedroom: rgb('#e3e1ee'), bathroom: rgb('#d6e8ee'), office: rgb('#e8e6da'), laundry: rgb('#dbe3e8'), terrace: rgb('#d9e6d5') },
}
const DAY = { ground: rgb('#dce3e1'), sky: 0.86, sun: 0.2, lamp: [0.2, 0.02, -0.42] as Vec3 }
const COLD = rgb('#ffffff'), HOT = rgb('#e2572b'), PICKED = rgb('#1d5c50')

/** A radiator as a row of upright columns, standing just off its wall. */
function columns(d: Draft, hot: Set<string>, picked: string | null): number[] {
  const out: number[] = []
  for (const r of d.radiators) {
    const room = d.rooms.find(x => x.id === r.roomId)
    if (!room) continue
    const { dir, into } = sideOf(room, r.side), [a, b] = ends(room, r)
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(3, Math.round(length / 0.11)), step = length / n
    const colour = hot.has(r.roomId) ? HOT : r.id === picked ? PICKED : COLD
    const at = (t: number, out2: number, y: number): Vec3 => [a[0] + dir[0] * t + into[0] * out2, y, a[1] + dir[1] * t + into[1] * out2]
    const quad = (p: Vec3[], normal: Vec3, shade = 1) => { for (const i of [0, 1, 2, 0, 2, 3]) out.push(...p[i]!, ...normal, colour[0] * shade, colour[1] * shade, colour[2] * shade, 0) }
    const near = 0.09, far = 0.22, low = 0.1, high = 0.62
    for (let i = 0; i < n; i++) {
      const s = i * step + step * 0.1, e = (i + 1) * step - step * 0.1
      quad([at(s, far, low), at(e, far, low), at(e, far, high), at(s, far, high)], [into[0], 0, into[1]])
      quad([at(s, near, high), at(e, near, high), at(e, far, high), at(s, far, high)], [0, 1, 0])
      quad([at(s, near, low), at(s, far, low), at(s, far, high), at(s, near, high)], [-dir[0], 0, -dir[1]], 0.85)
      quad([at(e, near, low), at(e, far, low), at(e, far, high), at(e, near, high)], [dir[0], 0, dir[1]], 0.85)
    }
    // The back, a little darker, joins the columns.
    quad([at(0, 0.12, low + 0.04), at(length, 0.12, low + 0.04), at(length, 0.12, high - 0.04), at(0, 0.12, high - 0.04)], [into[0], 0, into[1]], 0.72)
  }
  return out
}

/** The app's own 3D view, with radiators added to the model. */
export function House3D({ draft, room, picked, hot, label, onRoom }: {
  draft: Draft; room: string | null; picked: string | null; hot: Set<string>; label: (roomId: string) => ReactNode; onRoom: (id: string | null) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const names = useRef(new Map<string, HTMLElement>())
  const [failed, setFailed] = useState(false)
  const floor = useMemo(() => floorOf(draft), [draft])
  const latest = useRef(floor)
  latest.current = floor

  useEffect(() => {
    try { view.current = new View(canvas.current!, DAY) } catch { setFailed(true); return }
    view.current.onFrame = project => {
      for (const r of latest.current.rooms) {
        const el = names.current.get(r.id), [x, y] = centre(r.points), at = project([x, 0, y])
        if (el) el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`
      }
    }
    return () => { view.current?.destroy(); view.current = null }
  }, [])
  useEffect(() => { view.current?.frame(floor) }, [floor])
  const heat = [...hot].join()
  useEffect(() => {
    const mesh = buildHouse(floor, new Map(), room, LOOK), extra = columns(draft, hot, picked)
    const solid = new Float32Array(mesh.solid.length + extra.length)
    solid.set(mesh.solid)
    solid.set(extra, mesh.solid.length)
    view.current?.setMesh({ solid, glass: mesh.glass })
  }, [floor, draft, room, picked, heat])
  useEffect(() => view.current?.draw())

  const drag = useRef<{ x: number; y: number; far: number } | null>(null)
  return (
    <div className="map">
      <canvas ref={canvas} role="img" aria-label="The home in 3D. Drag to turn it."
        onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY, far: 0 }; canvas.current!.setPointerCapture(e.pointerId) }}
        onPointerMove={e => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x, dy = e.clientY - d.y
          drag.current = { x: e.clientX, y: e.clientY, far: d.far + Math.abs(dx) + Math.abs(dy) }
          if (drag.current.far > 5) view.current?.turn(-dx * 0.008, dy * 0.006)
        }}
        onPointerCancel={() => { drag.current = null }}
        onPointerUp={e => {
          const far = drag.current?.far ?? 9
          drag.current = null
          const p = far <= 5 && view.current?.pick(e.clientX, e.clientY)
          if (p) onRoom(roomAt(floor, p)?.id ?? null)
        }} />
      {failed && <p className="map-failed">This browser can't show the 3D view.</p>}
      <div className="pins" hidden={failed}>
        {draft.rooms.map(r => <span key={r.id} ref={el => { if (el) names.current.set(r.id, el); else names.current.delete(r.id) }} className="room-label" data-selected={r.id === room}>{label(r.id)}</span>)}
      </div>
    </div>
  )
}

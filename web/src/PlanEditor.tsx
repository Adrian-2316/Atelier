import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as PointerDown } from 'react'
import { area, bounds, carryOpenings, centre, parsePlan, round, wallsOf } from '../../shared/plan.ts'
import { ROOM_TYPES } from '../../shared/types.ts'
import type { Floor, HomeSnapshot, Plan, Point, Room, RoomType } from '../../shared/types.ts'
import { api } from './api.ts'
import { PlanReader } from './PlanReader.tsx'
import { Modal, Problem, useAction } from './ui.tsx'
import { readNotice } from './Welcome.tsx'

const TYPE_NAMES: Record<RoomType, string> = {
  living: 'Living room', kitchen: 'Kitchen', dining: 'Dining room', bedroom: 'Bedroom', bathroom: 'Bathroom', hall: 'Hall', office: 'Office',
  laundry: 'Laundry', storage: 'Storage', garage: 'Garage', terrace: 'Terrace', other: 'Other',
}
let counter = 0
const newId = (p: string) => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`
const same = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.03
const snap = (n: number) => round(n, 0.05)

export function newRoom(rooms: Room[]): Room {
  const x = rooms.length ? Math.max(...rooms.flatMap(r => r.points.map(p => p[0]))) : 0
  const y = rooms.length ? Math.min(...rooms.flatMap(r => r.points.map(p => p[1]))) : 0
  return { id: newId('r'), name: 'New room', type: 'other', points: [[x, y], [x + 4, y], [x + 4, y + 3], [x, y + 3]] }
}

type Selection = { type: 'room' | 'opening'; id: string } | null
type Drag = { kind: 'corner'; from: Point; start: Floor } | { kind: 'room'; id: string; grab: Point; start: Floor } | null

export function PlanEditor({ start, floor: first, notice, onClose }: { start: Plan; floor?: string; notice?: string; onClose: () => void }) {
  const [plan, setPlan] = useState(start)
  const [undo, setUndo] = useState<Plan[]>([])
  const [message, setMessage] = useState(notice)
  const [floorId, setFloorId] = useState(first ?? start.floors[0]!.id)
  const [selected, setSelected] = useState<Selection>(null)
  const [tool, setTool] = useState<'door' | 'window' | null>(null)
  const [reading, setReading] = useState<HomeSnapshot | null>(null)
  const [leaving, setLeaving] = useState(false)
  const drag = useRef<Drag>(null)
  const svg = useRef<SVGSVGElement>(null)
  const { busy, error, run, setError } = useAction()
  const floor = plan.floors.find(f => f.id === floorId) ?? plan.floors[0]!
  const changedPlan = undo.length > 0 || notice !== undefined

  const put = (next: Floor, p = plan): Plan => ({ floors: p.floors.map(f => (f.id === next.id ? next : f)) })
  const commit = (next: Plan) => { setUndo(u => [...u.slice(-49), plan]); setPlan(next); setError(null) }
  const change = (next: Floor) => commit(put(next))
  const back = () => { const last = undo.at(-1); if (last) { setPlan(last); setUndo(undo.slice(0, -1)); setSelected(null) } }

  // The drawing keeps its frame during a drag, so the page doesn't slide under the finger.
  const [box, setBox] = useState(() => bounds(floor))
  useEffect(() => { if (!drag.current) setBox(bounds(floor)) }, [floor])
  const pad = Math.max(1.2, (box.x1 - box.x0) * 0.08)
  const frame = `${box.x0 - pad} ${box.y0 - pad} ${box.x1 - box.x0 + pad * 2} ${box.y1 - box.y0 + pad * 2}`
  const scale = Math.max(box.x1 - box.x0, box.y1 - box.y0) + pad * 2
  const walls = useMemo(() => wallsOf(floor), [floor])
  const at = (e: PointerDown): Point => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return [p.x, p.y]
  }

  /** Moves a corner, along with the same corner of the rooms next to it. */
  const moveCorner = (f: Floor, from: Point, to: Point): Floor => ({
    ...f, rooms: f.rooms.map(r => ({ ...r, points: r.points.map(p => (same(p, from) ? to : p)) })),
  })
  const drop = useRef<Floor | null>(null) // where a drag has got to, without waiting for React
  const drawDrag = (from: Floor, next: Floor) => { drop.current = carryOpenings(from, next); setPlan(put(drop.current)) }
  const begin = (e: PointerDown, d: NonNullable<Drag>) => { e.stopPropagation(); drag.current = d; svg.current!.setPointerCapture(e.pointerId) }
  const move = (e: PointerDown) => {
    const d = drag.current
    if (!d) return
    const [x, y] = at(e)
    if (d.kind === 'corner') {
      // Line up with other corners when close to them.
      const others = d.start.rooms.flatMap(r => r.points).filter(p => !same(p, d.from))
      const pull = (v: number, i: 0 | 1) => { const near = others.map(p => p[i]).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]; return near !== undefined && Math.abs(near - v) < scale * 0.012 ? near : snap(v) }
      drawDrag(d.start, moveCorner(d.start, d.from, [pull(x, 0), pull(y, 1)]))
    } else {
      const dx = snap(x - d.grab[0]), dy = snap(y - d.grab[1])
      drawDrag(d.start, { ...d.start, rooms: d.start.rooms.map(r => (r.id === d.id ? { ...r, points: r.points.map(([a, b]): Point => [round(a + dx), round(b + dy)]) } : r)) })
    }
  }
  const end = () => {
    const d = drag.current
    drag.current = null
    const after = drop.current
    drop.current = null
    if (!d || !after) return
    if (JSON.stringify(d.start) !== JSON.stringify(after)) setUndo(u => [...u.slice(-49), put(d.start)])
    setBox(bounds(after))
  }

  const addOpening = (e: PointerDown) => {
    const p = at(e), width = tool === 'door' ? 0.8 : 1.2
    const best = walls.filter(w => w.kind === 'wall').map(w => {
      const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), d: Point = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l]
      const t = Math.min(l, Math.max(0, (p[0] - w.a[0]) * d[0] + (p[1] - w.a[1]) * d[1]))
      return { w, l, d, t, off: Math.hypot(w.a[0] + d[0] * t - p[0], w.a[1] + d[1] * t - p[1]) }
    }).sort((a, b) => a.off - b.off)[0]
    if (!best || best.off > scale * 0.05) return setError('Tap on a wall.')
    const size = Math.min(width, best.l - 0.1)
    if (size < 0.3) return setError(`That wall is too short for a ${tool}.`)
    const from = Math.min(best.l - size - 0.05, Math.max(0.05, best.t - size / 2))
    const spot = (t: number): Point => [round(best.w.a[0] + best.d[0] * t), round(best.w.a[1] + best.d[1] * t)]
    const id = newId('o')
    change({ ...floor, openings: [...floor.openings, { id, kind: tool!, a: spot(from), b: spot(from + size) }] })
    setSelected({ type: 'opening', id })
    setTool(null)
  }

  const room = selected?.type === 'room' ? floor.rooms.find(r => r.id === selected.id) : undefined
  const opening = selected?.type === 'opening' ? floor.openings.find(o => o.id === selected.id) : undefined
  const width = round(box.x1 - box.x0, 0.05)
  const editRoom = (patch: Partial<Room>) => change({ ...floor, rooms: floor.rooms.map(r => (r.id === room!.id ? { ...r, ...patch } : r)) })
  const resize = (to: number) => {
    const factor = to / (box.x1 - box.x0)
    if (!(to >= 1 && to <= 200)) return
    const scalePoint = ([x, y]: Point): Point => [round((x - box.x0) * factor), round((y - box.y0) * factor)]
    change({ ...floor, rooms: floor.rooms.map(r => ({ ...r, points: r.points.map(scalePoint) })), openings: floor.openings.map(o => ({ ...o, a: scalePoint(o.a), b: scalePoint(o.b) })) })
  }
  const save = () => run(async () => { await api.savePlan(parsePlan({ floors: plan.floors.filter(f => f.rooms.length) })); onClose() })

  return (
    <div className="editor">
      <header className="bar">
        <strong className="home-name">Edit the plan</strong>
        <div className="actions">
          <button type="button" disabled={!undo.length} onClick={back}>Undo</button>
          <button type="button" onClick={() => (changedPlan ? setLeaving(true) : onClose())}>Cancel</button>
          <button type="button" className="primary" disabled={busy || !plan.floors.some(f => f.rooms.length)} onClick={() => void save()}>Save plan</button>
        </div>
      </header>
      {message && <p className="callout" role="status">{message} <button type="button" className="link" onClick={() => setMessage(undefined)}>Got it</button></p>}
      <Problem>{error}</Problem>
      <div className="editor-body">
        <svg ref={svg} viewBox={frame} data-tool={tool} role="group" aria-label={`Plan of ${floor.name}`} onPointerDown={e => (tool ? addOpening(e) : setSelected(null))} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          {floor.rooms.map(r => (
            <polygon key={r.id} className="plan-room" data-selected={r.id === room?.id} points={r.points.map(p => p.join()).join(' ')}
              onPointerDown={e => { if (tool) return; setSelected({ type: 'room', id: r.id }); if (r.id === room?.id) begin(e, { kind: 'room', id: r.id, grab: at(e), start: floor }); else e.stopPropagation() }} />
          ))}
          {walls.map((w, i) => w.kind === 'wall' && <line key={i} className="plan-wall" x1={w.a[0]} y1={w.a[1]} x2={w.b[0]} y2={w.b[1]} strokeWidth={0.13} />)}
          {floor.openings.map(o => (
            <g key={o.id} className="plan-opening" data-kind={o.kind} data-selected={o.id === opening?.id} onPointerDown={e => { if (tool) return; e.stopPropagation(); setSelected({ type: 'opening', id: o.id }) }}>
              <line className="hit" x1={o.a[0]} y1={o.a[1]} x2={o.b[0]} y2={o.b[1]} strokeWidth={scale * 0.04} />
              <line x1={o.a[0]} y1={o.a[1]} x2={o.b[0]} y2={o.b[1]} strokeWidth={0.13} />
            </g>
          ))}
          {floor.rooms.map(r => { const [x, y] = centre(r.points), xs = r.points.map(p => p[0]); return <text key={r.id} x={x} y={y} fontSize={Math.min(0.42, scale * 0.028, ((Math.max(...xs) - Math.min(...xs)) * 1.6) / Math.max(8, r.name.length))}><tspan x={x}>{r.name}</tspan><tspan x={x} dy="1.25em" className="sub">{area(r.points).toFixed(1)} m²</tspan></text> })}
          {room && !tool && room.points.map((p, i) => <circle key={i} className="corner" cx={p[0]} cy={p[1]} r={scale * 0.014} onPointerDown={e => begin(e, { kind: 'corner', from: p, start: floor })} />)}
        </svg>
        <aside className="panel">
          {plan.floors.length > 1 && <div className="choice" role="group" aria-label="Floor">{plan.floors.map(f => <button key={f.id} type="button" aria-pressed={f.id === floor.id} onClick={() => { setFloorId(f.id); setSelected(null) }}>{f.name}</button>)}</div>}
          {tool ? <><p>Tap the wall where the {tool} goes.</p><button type="button" onClick={() => setTool(null)}>Cancel</button></>
            : room ? (
              <section>
                <h2>{room.name}</h2>
                <label>Name<input value={room.name} maxLength={60} onChange={e => editRoom({ name: e.target.value })} /></label>
                <label>Kind<select value={room.type} onChange={e => editRoom({ type: e.target.value as RoomType, name: room.name === 'New room' ? TYPE_NAMES[e.target.value as RoomType] : room.name })}>{ROOM_TYPES.map(t => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}</select></label>
                <p className="hint">Drag a corner to change its shape. Drag the room to move it.</p>
                <div className="actions">
                  <button type="button" onClick={() => editRoom({ points: longestSplit(room.points) })}>Add a corner</button>
                  <button type="button" className="danger" onClick={() => { change({ ...floor, rooms: floor.rooms.filter(r => r.id !== room.id) }); setSelected(null) }}>Delete room</button>
                </div>
              </section>
            ) : opening ? (
              <section>
                <h2>{opening.kind === 'door' ? 'Door' : 'Window'}</h2>
                <Metres key={opening.id} label="Width (m)" value={round(Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1]), 0.05)} onChange={w => {
                  if (!(w >= 0.3 && w <= 20)) return
                  const l = Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1]), k = (w / l - 1) / 2
                  const dx = (opening.b[0] - opening.a[0]) * k, dy = (opening.b[1] - opening.a[1]) * k
                  change({ ...floor, openings: floor.openings.map(o => (o.id === opening.id ? { ...o, a: [round(o.a[0] - dx), round(o.a[1] - dy)], b: [round(o.b[0] + dx), round(o.b[1] + dy)] } : o)) })
                }} />
                <button type="button" className="danger" onClick={() => { change({ ...floor, openings: floor.openings.filter(o => o.id !== opening.id) }); setSelected(null) }}>Delete {opening.kind}</button>
              </section>
            ) : (
              <section>
                <h2>{floor.name}</h2>
                <div className="actions">
                  <button type="button" onClick={() => { const r = newRoom(floor.rooms); change({ ...floor, rooms: [...floor.rooms, r] }); setSelected({ type: 'room', id: r.id }) }}>Add a room</button>
                  <button type="button" onClick={() => setTool('door')}>Add a door</button>
                  <button type="button" onClick={() => setTool('window')}>Add a window</button>
                </div>
                <label>Floor name<input value={floor.name} maxLength={60} onChange={e => change({ ...floor, name: e.target.value })} /></label>
                {floor.rooms.length > 0 && <Metres key={`${floor.id}${width}`} label="Total width (m)" value={width} onChange={resize} />}
                <p className="hint">Changing the width scales the whole floor. Tap a room, door or window to edit it.</p>
                <h3>Floors</h3>
                <div className="actions">
                  <button type="button" disabled={plan.floors.length >= 6} onClick={() => { const f: Floor = { id: newId('f'), name: `Floor ${plan.floors.length}`, rooms: [newRoom([])], openings: [] }; commit({ floors: [...plan.floors, f] }); setFloorId(f.id) }}>Draw another floor</button>
                  <button type="button" disabled={plan.floors.length >= 6 || busy} onClick={() => void run(async () => setReading(await api.home()))}>Read another floor's plan</button>
                  {plan.floors.length > 1 && <button type="button" className="danger" onClick={() => { commit({ floors: plan.floors.filter(f => f.id !== floor.id) }); setFloorId(plan.floors.find(f => f.id !== floor.id)!.id) }}>Delete this floor</button>}
                </div>
              </section>
            )}
        </aside>
      </div>
      {reading && (
        <Modal title="Read another floor" onClose={() => setReading(null)}>
          <PlanReader home={reading} floorName={`Floor ${plan.floors.length}`} onDraft={({ floor: f, measured }) => { commit({ floors: [...plan.floors, f] }); setFloorId(f.id); setMessage(readNotice(measured)); setReading(null) }} />
        </Modal>
      )}
      {leaving && (
        <Modal title="Leave without saving?" onClose={() => setLeaving(false)}>
          <p>Your changes to the plan will be lost.</p>
          <div className="actions"><button type="button" className="danger" onClick={onClose}>Leave without saving</button><button type="button" onClick={() => setLeaving(false)}>Keep editing</button></div>
        </Modal>
      )}
    </div>
  )
}

/** Puts a new corner in the middle of the longest side. */
function longestSplit(points: Point[]): Point[] {
  let side = 0, longest = 0
  points.forEach((a, i) => { const b = points[(i + 1) % points.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > longest) { longest = l; side = i } })
  const a = points[side]!, b = points[(side + 1) % points.length]!
  return [...points.slice(0, side + 1), [round((a[0] + b[0]) / 2), round((a[1] + b[1]) / 2)], ...points.slice(side + 1)]
}

/** A length field that applies on blur or Enter, and accepts a comma as the decimal mark. */
function Metres({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value))
  const done = () => { const n = Number(text.replace(',', '.')); if (Number.isFinite(n) && n !== value) onChange(n) }
  return <label>{label}<input inputMode="decimal" value={text} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done() }} /></label>
}

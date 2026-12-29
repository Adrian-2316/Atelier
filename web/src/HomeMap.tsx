import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as PointerDown } from 'react'
import { centre, contains, roomAt } from '../../shared/plan.ts'
import { isActive, summary } from '../../shared/devices.ts'
import type { Device, Floor, Point, Room } from '../../shared/types.ts'
import { buildHouse } from './gl/house.ts'
import type { Look } from './gl/house.ts'
import { View } from './gl/view.ts'
import type { Light } from './gl/view.ts'
import type { Vec3 } from './gl/math.ts'
import { Icon } from './ui.tsx'

const rgb = (hex: string): Vec3 => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3
const tints = (colours: Record<string, string>) => Object.fromEntries(Object.entries(colours).map(([type, hex]) => [type, rgb(hex)]))
const DAY: { look: Look; light: Light } = {
  look: { floor: rgb('#e9edeb'), floorSelected: rgb('#b5d3ca'), floors: tints({ living: '#eee3d2', kitchen: '#e2e8d8', dining: '#eee0d8', bedroom: '#e3e1ee', bathroom: '#d6e8ee', office: '#e8e6da', laundry: '#dbe3e8', terrace: '#d9e6d5' }), wall: rgb('#f7f9f8'), cut: rgb('#223638'), slab: rgb('#c4cfcc'), glass: rgb('#8fb9cc') },
  light: { ground: rgb('#dce3e1'), sky: 0.86, sun: 0.2, lamp: [0.2, 0.02, -0.42] },
}
const NIGHT: { look: Look; light: Light } = {
  look: { floor: rgb('#7f9494'), floorSelected: rgb('#5fae9c'), floors: tints({ living: '#948976', kitchen: '#849276', dining: '#93807a', bedroom: '#827f98', bathroom: '#6f919b', office: '#8d8a76', laundry: '#758a94', terrace: '#749070' }), wall: rgb('#93a7a7'), cut: rgb('#dfe9e6'), slab: rgb('#5d7272'), glass: rgb('#86a9ba') },
  light: { ground: rgb('#172224'), sky: 0.52, sun: 0.14, lamp: [0.72, 0.46, 0.1] },
}

/** True while the system uses a dark colour scheme. */
function useNight() {
  const [query] = useState(() => matchMedia('(prefers-color-scheme: dark)'))
  const [night, setNight] = useState(query.matches)
  useEffect(() => { const update = () => setNight(query.matches); query.addEventListener('change', update); return () => query.removeEventListener('change', update) }, [query])
  return night
}

/** Places in a room where its name could go, best first. */
function labelSpots(room: Room): Vec3[] {
  const [cx, cy] = centre(room.points)
  const xs = room.points.map(p => p[0]), ys = room.points.map(p => p[1])
  const top = Math.min(...ys), bottom = Math.max(...ys), left = Math.min(...xs), right = Math.max(...xs)
  const spots: Point[] = [[cx, (cy * 2 + bottom) / 3], [cx, (cy + bottom * 2) / 3], [cx, cy], [cx, (cy * 2 + top) / 3], [cx, (cy + top * 2) / 3],
    ...[0.25, 0.75].flatMap((k): Point[] => [0.35, 0.65].map(j => [left + (right - left) * k, top + (bottom - top) * j]))]
  return spots.filter(p => contains(room.points, p)).map(([x, y]) => [x, 0, y])
}

type Box = [left: number, top: number, right: number, bottom: number]
const touches = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

interface Pin { el: HTMLElement; spots: Vec3[]; last: number }

/** Puts devices where they are, then room names where they don't cover a device or each other. A name with no space is hidden. */
function arrange(pins: Iterable<Pin>, project: (p: Vec3) => { x: number; y: number }) {
  const taken: Box[] = []
  const ordered = [...pins].sort((a, b) => a.spots.length - b.spots.length)
  for (const pin of ordered) {
    const w = pin.el.offsetWidth / 2, h = pin.el.offsetHeight / 2, label = pin.spots.length !== 1
    const boxes = pin.spots.map((s): Box => { const { x, y } = project(s); return [x - w, y - h, x + w, y + h] })
    const free = (i: number) => boxes[i] !== undefined && !taken.some(t => touches(t, boxes[i]!))
    const at = !label ? 0 : free(pin.last) ? pin.last : boxes.findIndex((_, i) => free(i))
    pin.el.style.visibility = at < 0 ? 'hidden' : 'visible'
    if (at < 0) continue
    pin.last = at
    const box = boxes[at]!
    taken.push(box)
    pin.el.style.transform = `translate(${box[0].toFixed(1)}px, ${box[1].toFixed(1)}px)`
  }
}

export function HomeMap({ floor, devices, selectedRoom, selectedDevice, placing, onRoom, onDevice, onPlace }: {
  floor: Floor; devices: Device[]; selectedRoom: string | null; selectedDevice: string | null; placing: Device | null
  onRoom: (id: string | null) => void; onDevice: (id: string) => void; onPlace: (p: Point) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const pins = useRef(new Map<string, Pin>())
  const [failed, setFailed] = useState<string | null>(null)
  const [turn, setTurn] = useState(0)
  const night = useNight()
  const theme = night ? NIGHT : DAY
  const here = useMemo(() => devices.filter(d => d.floorId === floor.id && d.position), [devices, floor.id])
  const lit = floor.rooms.map(r => {
    const lamps = here.filter(d => d.roomId === r.id && d.kind === 'light' && d.state.online && d.state.on)
    return lamps.length ? Math.min(1, 0.35 + lamps.reduce((s, d) => s + (d.state.brightness ?? 100) / 100, 0) * 0.65) : 0
  }).join(',')

  useEffect(() => {
    try { view.current = new View(canvas.current!, theme.light) } catch (e) { setFailed((e as Error).message); return }
    view.current.onFrame = project => arrange(pins.current.values(), project)
    // Phones take the 3D context away from pages in the background. Start again with a new canvas once the page is visible.
    const el = canvas.current!
    const again = () => { if (!document.hidden) setTurn(t => t + 1) }
    const lost = () => { if (document.hidden) document.addEventListener('visibilitychange', again); else again() }
    el.addEventListener('webglcontextlost', lost)
    return () => {
      el.removeEventListener('webglcontextlost', lost)
      document.removeEventListener('visibilitychange', again)
      view.current?.destroy()
      view.current = null
    }
    // The view lives as long as the canvas. Everything else is passed to it below.
  }, [turn])
  useEffect(() => view.current?.frame(floor), [floor, turn])
  useEffect(() => view.current?.setLight(theme.light), [theme, turn])
  useEffect(() => {
    const glow = new Map(floor.rooms.map((r, i) => [r.id, Number(lit.split(',')[i])]))
    view.current?.setMesh(buildHouse(floor, glow, selectedRoom, theme.look))
  }, [floor, lit, selectedRoom, theme, turn])
  useEffect(() => view.current?.draw())

  const pin = (key: string, spots: Vec3[]) => (el: HTMLElement | null) => {
    if (el) pins.current.set(key, { el, spots, last: pins.current.get(key)?.last ?? 0 })
    else if (pins.current.get(key)?.el.isConnected === false) pins.current.delete(key)
  }

  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const moved = useRef(0)
  const down = (e: PointerDown) => {
    if (fingers.current.size === 0) moved.current = 0
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    canvas.current!.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerDown) => {
    const was = fingers.current.get(e.pointerId), v = view.current
    if (!was || !v) return
    const dx = e.clientX - was.x, dy = e.clientY - was.y
    moved.current += Math.abs(dx) + Math.abs(dy)
    if (fingers.current.size === 2) {
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      if (before > 10) v.scale(after / before)
      v.slide(dx / 2, dy / 2)
    } else if (e.buttons & 2 || e.shiftKey) v.slide(dx, dy)
    else if (moved.current > 5) v.turn(-dx * 0.008, dy * 0.006)
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const up = (e: PointerDown) => {
    const only = fingers.current.size === 1 && fingers.current.has(e.pointerId)
    fingers.current.delete(e.pointerId)
    if (!only || moved.current > 5 || e.type === 'pointercancel') return
    const p = view.current?.pick(e.clientX, e.clientY)
    if (!p) return
    if (placing) { if (roomAt(floor, p)) onPlace(p) } else onRoom(roomAt(floor, p)?.id ?? null)
  }
  useEffect(() => {
    const el = canvas.current!
    const wheel = (e: WheelEvent) => { e.preventDefault(); view.current?.scale(Math.exp(-e.deltaY * 0.0012)) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [turn])

  const keys: Record<string, () => void> = {
    ArrowLeft: () => view.current?.turn(-0.12, 0), ArrowRight: () => view.current?.turn(0.12, 0),
    ArrowUp: () => view.current?.turn(0, 0.1), ArrowDown: () => view.current?.turn(0, -0.1),
    '+': () => view.current?.scale(1.15), '-': () => view.current?.scale(1 / 1.15),
  }

  return (
    <div className="map" data-placing={placing !== null}>
      <canvas key={turn} ref={canvas} tabIndex={0} role="img" aria-label={`3D map of ${floor.name}. Turn it with the arrow keys. Every room and device is also in the list.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={e => e.preventDefault()}
        onKeyDown={e => { const f = keys[e.key]; if (f) { e.preventDefault(); f() } }} />
      {failed && <p className="map-failed">The 3D map can't be shown here. {failed} You can still use the list of rooms and devices.</p>}
      <div className="pins" hidden={failed !== null}>
        {floor.rooms.map(r => {
          const inside = here.filter(d => d.roomId === r.id)
          const heat = inside.find(d => d.kind === 'thermostat' && d.state.current !== undefined && d.state.online)
          return <span key={r.id} ref={pin(`r${r.id}`, labelSpots(r))} className="room-label" data-selected={r.id === selectedRoom}>{r.name}{heat && <b>{Math.round(heat.state.current! * 10) / 10}°</b>}</span>
        })}
        {here.map(d => (
          <button key={d.id} type="button" ref={pin(`d${d.id}`, [[d.position![0], 0.2, d.position![1]]])} className="pin" title={d.name}
            data-kind={d.kind} data-on={isActive(d)} data-off={!d.state.online}
            data-selected={d.id === selectedDevice || d.id === placing?.id} aria-label={`${d.name}: ${summary(d.kind, d.state)}`} onClick={() => onDevice(d.id)}>
            <Icon name={d.kind} />
          </button>
        ))}
      </div>
      <div className="map-tools">
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => view.current?.scale(1.25)}><Icon name="plus" /></button>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => view.current?.scale(0.8)}><Icon name="minus" /></button>
        <button type="button" aria-label="Look from above" title="Look from above" onClick={() => view.current?.fromAbove()}><Icon name="above" /></button>
        <button type="button" aria-label="Reset the view" title="Reset the view" onClick={() => view.current?.reset()}><Icon name="reset" /></button>
      </div>
    </div>
  )
}

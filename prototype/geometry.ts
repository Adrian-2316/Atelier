import { area, carryOpenings, contains, round } from '../shared/plan.ts'
import type { Floor, Opening, Point, Room } from '../shared/types.ts'

/** Stuck to one side of a room, so it goes where the wall goes. */
export interface Radiator {
  id: string
  roomId: string
  /** Which side of the room: from corner `side` to the next one. */
  side: number
  /** Where its middle is along that side, from 0 to 1. */
  at: number
  width: number
}

/** A home being drawn. Pictures are measured in pixels, everything else in metres. */
export interface Draft {
  /** Metres for each pixel of the picture. */
  scale: number
  rooms: Room[]
  openings: Opening[]
  radiators: Radiator[]
}

export const floorOf = (d: Draft): Floor => ({ id: 'draft', name: 'Ground floor', rooms: d.rooms, openings: d.openings })

export function sideOf(room: Room, side: number) {
  const a = room.points[side]!, b = room.points[(side + 1) % room.points.length]!
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  // The normal that points into the room, whichever way round its corners go.
  const left: Point = [-dir[1], dir[0]]
  const into: Point = contains(room.points, [mid[0] + left[0] * 0.05, mid[1] + left[1] * 0.05]) ? left : [-left[0], -left[1]]
  return { a, b, length, dir, mid, into }
}

/** Sets the scale from one known length. What is already drawn grows or shrinks with the picture. */
export function rescale(d: Draft, pixels: number, metres: number): Draft {
  const scale = metres / pixels, k = scale / d.scale
  const p = ([x, y]: Point): Point => [round(x * k), round(y * k)]
  return { ...d, scale, rooms: d.rooms.map(r => ({ ...r, points: r.points.map(p) })), openings: d.openings.map(o => ({ ...o, a: p(o.a), b: p(o.b) })) }
}

/**
 * Gives one side of a room an exact length by moving the wall at its far end.
 * Rooms that share that wall change too. Returns a message if one would get too small.
 */
export function setLength(d: Draft, roomId: string, side: number, length: number): Draft | string {
  const room = d.rooms.find(r => r.id === roomId)!
  const s = sideOf(room, side), by = length - s.length
  const axis = Math.abs(s.dir[0]) > 0.99 ? 0 : Math.abs(s.dir[1]) > 0.99 ? 1 : null
  if (axis === null) return 'Slanted walls are not part of this prototype.'
  const line = s.b[axis], to = round(line + s.dir[axis] * by)
  const rooms = d.rooms.map(r => ({ ...r, points: r.points.map((p): Point => (Math.abs(p[axis] - line) < 0.03 ? (axis === 0 ? [to, p[1]] : [p[0], to]) : p)) }))
  for (const [i, r] of rooms.entries()) {
    const was = d.rooms[i]!
    const flipped = r.points.some((_, n) => { const old = sideOf(was, n), now = sideOf(r, n); return !(now.length >= 0.5) || now.dir[0] * old.dir[0] + now.dir[1] * old.dir[1] < 0 })
    if (flipped || area(r.points) < 0.5) return `That would leave no space for ${r.name}.`
  }
  const openings = carryOpenings(floorOf(d), { ...floorOf(d), rooms }).openings
  return { ...d, rooms, openings }
}

/** The side of a room nearest to a point, and how far along it. */
export function nearestSide(room: Room, p: Point) {
  return room.points.map((_, side) => {
    const s = sideOf(room, side)
    const t = Math.min(s.length, Math.max(0, (p[0] - s.a[0]) * s.dir[0] + (p[1] - s.a[1]) * s.dir[1]))
    return { side, t, length: s.length, off: Math.hypot(s.a[0] + s.dir[0] * t - p[0], s.a[1] + s.dir[1] * t - p[1]) }
  }).sort((a, b) => a.off - b.off)[0]!
}

/** Puts a radiator on the wall nearest to a point in a room, or says why it can't go there. */
export function hang(d: Draft, radiator: Pick<Radiator, 'id' | 'width'>, room: Room, p: Point): Radiator | string {
  const near = nearestSide(room, p)
  const width = Math.min(radiator.width, round(near.length - 0.2))
  if (width < 0.3) return 'That wall is too short for a radiator.'
  const half = width / 2 + 0.05
  const at = Math.min(near.length - half, Math.max(half, near.t)) / near.length
  const r: Radiator = { id: radiator.id, roomId: room.id, side: near.side, at, width }
  const [a, b] = ends(room, r)
  const s = sideOf(room, near.side)
  const along = (q: Point) => (q[0] - s.a[0]) * s.dir[0] + (q[1] - s.a[1]) * s.dir[1]
  const off = (q: Point) => Math.abs((q[1] - s.a[1]) * s.dir[0] - (q[0] - s.a[0]) * s.dir[1])
  const blocked = d.openings.some(o => o.kind === 'door' && off(o.a) < 0.2 && off(o.b) < 0.2 && Math.min(along(o.a), along(o.b)) < along(b) && Math.max(along(o.a), along(o.b)) > along(a))
  return blocked ? 'There is a door there.' : r
}

/** Both ends of a radiator, on the wall line. */
export function ends(room: Room, r: Radiator): [Point, Point] {
  const s = sideOf(room, r.side), width = Math.min(r.width, s.length - 0.1), m = r.at * s.length
  const t = Math.min(s.length - width / 2, Math.max(width / 2, m))
  const at = (k: number): Point => [s.a[0] + s.dir[0] * k, s.a[1] + s.dir[1] * k]
  return [at(t - width / 2), at(t + width / 2)]
}

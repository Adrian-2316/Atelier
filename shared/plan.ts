import { ROOM_TYPES } from './types.ts'
import type { Floor, Opening, Plan, Point, Room } from './types.ts'

export class PlanError extends Error {}

const LIMIT_METRES = 500

function text(value: unknown, fallback: string, max = 60): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback
}

function point(value: unknown): Point {
  if (!Array.isArray(value) || value.length !== 2) throw new PlanError('A corner needs an x and a y.')
  const [x, y] = value
  if (typeof x !== 'number' || typeof y !== 'number' || !(Math.abs(x) <= LIMIT_METRES) || !(Math.abs(y) <= LIMIT_METRES))
    throw new PlanError('A corner is outside the drawing area.')
  return [round(x), round(y)]
}

export const round = (n: number, step = 0.01) => Math.round(n / step) / Math.round(1 / step)

export function area(points: Point[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]!, [x2, y2] = points[(i + 1) % points.length]!
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

export function contains(points: Point[], [x, y]: Point): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!, [xj, yj] = points[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** A point well inside the outline, also for L-shaped rooms. */
export function centre(points: Point[]): Point {
  const ys = points.map(p => p[1])
  const top = Math.min(...ys), bottom = Math.max(...ys)
  let best: Point = points[0]!, bestScore = -1
  for (let s = 1; s < 16; s++) {
    const y = top + ((bottom - top) * s) / 16
    const xs: number[] = []
    points.forEach(([x1, y1], i) => {
      const [x2, y2] = points[(i + 1) % points.length]!
      if (y1 > y !== y2 > y) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1))
    })
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const width = xs[i + 1]! - xs[i]!
      const score = width - Math.abs(y - (top + bottom) / 2) * 0.7
      if (score > bestScore) { bestScore = score; best = [(xs[i]! + xs[i + 1]!) / 2, y] }
    }
  }
  return best
}

export function bounds(floor: Floor) {
  const all = floor.rooms.flatMap(r => r.points)
  if (!all.length) return { x0: 0, y0: 0, x1: 10, y1: 8 }
  const xs = all.map(p => p[0]), ys = all.map(p => p[1])
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}

/** Checks a plan that came from outside and returns a clean copy. */
export function parsePlan(input: unknown): Plan {
  const floors = (input as Plan | null)?.floors
  if (!Array.isArray(floors)) throw new PlanError('The plan has no floors.')
  if (floors.length > 6) throw new PlanError('A home can have up to 6 floors.')
  const ids = new Set<string>()
  const id = (value: unknown) => {
    if (typeof value !== 'string' || !/^[\w-]{1,40}$/.test(value) || ids.has(value)) throw new PlanError('The plan has a missing or repeated id.')
    ids.add(value)
    return value
  }
  return {
    floors: floors.map((f, n): Floor => {
      if (!Array.isArray(f?.rooms) || !Array.isArray(f?.openings)) throw new PlanError('A floor is incomplete.')
      if (f.rooms.length > 60 || f.openings.length > 200) throw new PlanError('That floor has too many rooms or openings.')
      return {
        id: id(f.id),
        name: text(f.name, `Floor ${n + 1}`),
        rooms: f.rooms.map((r): Room => {
          if (!Array.isArray(r?.points) || r.points.length < 3 || r.points.length > 40) throw new PlanError('A room needs between 3 and 40 corners.')
          const points = r.points.map(point)
          if (area(points) < 0.2) throw new PlanError(`${text(r.name, 'A room')} is too small.`)
          return { id: id(r.id), name: text(r.name, 'Room'), type: ROOM_TYPES.includes(r.type) ? r.type : 'other', points }
        }),
        openings: f.openings.map((o): Opening => ({
          id: id(o?.id), kind: o.kind === 'window' ? 'window' : 'door', a: point(o.a), b: point(o.b),
        })),
      }
    }),
  }
}

/** Pulls nearly equal coordinates together, so rooms on both sides of a drawn wall share it. */
export function snapFloor(floor: Floor, tolerance = 0.28): Floor {
  const snapper = (values: number[]) => {
    const sorted = [...new Set(values)].sort((a, b) => a - b)
    const map = new Map<number, number>()
    let group: number[] = []
    const flush = () => {
      const mean = round(group.reduce((a, b) => a + b, 0) / group.length)
      for (const v of group) map.set(v, mean)
      group = []
    }
    for (const v of sorted) {
      if (group.length && v - group[0]! > tolerance) flush()
      group.push(v)
    }
    if (group.length) flush()
    return map
  }
  const corners = floor.rooms.flatMap(r => r.points)
  const xs = snapper(corners.map(p => p[0])), ys = snapper(corners.map(p => p[1]))
  const rooms = floor.rooms
    .map(r => {
      const moved = r.points.map(([x, y]): Point => [xs.get(x)!, ys.get(y)!])
      return { ...r, points: moved.filter((p, i) => { const q = moved[(i + 1) % moved.length]!; return p[0] !== q[0] || p[1] !== q[1] }) }
    })
    .filter(r => r.points.length >= 3 && area(r.points) >= 0.2)
  return { ...floor, rooms }
}

export interface WallPiece {
  a: Point
  b: Point
  kind: 'wall' | 'door' | 'window'
}

interface Line { origin: Point; dir: Point; spans: [number, number][]; cuts: number[]; openings: { from: number; to: number; kind: 'door' | 'window' }[] }

const along = (l: Line, p: Point) => (p[0] - l.origin[0]) * l.dir[0] + (p[1] - l.origin[1]) * l.dir[1]
const away = (l: Line, p: Point) => Math.abs((p[1] - l.origin[1]) * l.dir[0] - (p[0] - l.origin[0]) * l.dir[1])

/**
 * Turns room outlines into walls. Two rooms that touch give one wall, not two,
 * and doors and windows split the wall that they sit on.
 */
export function wallsOf(floor: Floor): WallPiece[] {
  const lines: Line[] = []
  for (const room of floor.rooms) {
    room.points.forEach((a, i) => {
      const b = room.points[(i + 1) % room.points.length]!
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (length < 0.02) return
      const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
      let line = lines.find(l => Math.abs(l.dir[0] * dir[1] - l.dir[1] * dir[0]) < 0.02 && away(l, a) < 0.08 && away(l, b) < 0.08)
      if (!line) lines.push(line = { origin: a, dir, spans: [], cuts: [], openings: [] })
      const t = [along(line, a), along(line, b)].sort((x, y) => x - y) as [number, number]
      line.spans.push(t)
      line.cuts.push(...t)
    })
  }
  for (const o of floor.openings) {
    const mid: Point = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]
    const length = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1])
    if (length < 0.2) continue
    const dir: Point = [(o.b[0] - o.a[0]) / length, (o.b[1] - o.a[1]) / length]
    const fits = lines
      .filter(l => Math.abs(l.dir[0] * dir[1] - l.dir[1] * dir[0]) < 0.2 && away(l, mid) < 0.4)
      .filter(l => l.spans.some(([s, e]) => along(l, mid) > s && along(l, mid) < e))
      .sort((p, q) => away(p, mid) - away(q, mid))
    const line = fits[0]
    if (!line) continue
    const [from, to] = [along(line, o.a), along(line, o.b)].sort((x, y) => x - y) as [number, number]
    line.openings.push({ from, to, kind: o.kind })
    line.cuts.push(from, to)
  }
  const pieces: WallPiece[] = []
  for (const l of lines) {
    const cuts = l.cuts.sort((x, y) => x - y).filter((c, i, all) => i === 0 || c - all[i - 1]! > 0.01)
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s = cuts[i]!, e = cuts[i + 1]!, mid = (s + e) / 2
      if (!l.spans.some(([p, q]) => mid > p && mid < q)) continue
      const opening = l.openings.find(o => mid > o.from && mid < o.to)
      const at = (t: number): Point => [l.origin[0] + l.dir[0] * t, l.origin[1] + l.dir[1] * t]
      pieces.push({ a: at(s), b: at(e), kind: opening?.kind ?? 'wall' })
    }
  }
  return pieces
}

export function roomAt(floor: Floor | undefined, p: Point): Room | undefined {
  return floor?.rooms.find(r => contains(r.points, p))
}

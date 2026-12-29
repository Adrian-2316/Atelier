import { roomAt, wallsOf } from '../../../shared/plan.ts'
import type { Floor, Point, RoomType } from '../../../shared/types.ts'
import type { Vec3 } from './math.ts'

/** The model is cut here, like an architect's section, so that you can see into every room. */
export const CUT = 1
const SILL = 0.7
const THICK = 0.11
const SLAB = 0.18

export interface Look {
  floor: Vec3
  /** Floor colour by room type. Types without one use `floor`. */
  floors: Partial<Record<RoomType, Vec3>>
  floorSelected: Vec3
  wall: Vec3
  cut: Vec3
  slab: Vec3
  glass: Vec3
}

/** Vertices of 10 floats: position, normal, colour, glow. */
export interface Mesh { solid: Float32Array; glass: Float32Array }

/** Splits a simple outline into triangles by cutting off ears. */
export function triangulate(points: Point[]): [Point, Point, Point][] {
  let area2 = 0
  points.forEach(([x1, y1], i) => { const [x2, y2] = points[(i + 1) % points.length]!; area2 += x1 * y2 - x2 * y1 })
  const p = area2 > 0 ? [...points] : [...points].reverse()
  const out: [Point, Point, Point][] = []
  const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  while (p.length > 3) {
    let cut = p.findIndex((b, i) => {
      const a = p[(i + p.length - 1) % p.length]!, c = p[(i + 1) % p.length]!
      if (side(a, b, c) <= 1e-9) return false
      return !p.some(q => q !== a && q !== b && q !== c && side(a, b, q) >= 0 && side(b, c, q) >= 0 && side(c, a, q) >= 0
        && !(q[0] === a[0] && q[1] === a[1]) && !(q[0] === b[0] && q[1] === b[1]) && !(q[0] === c[0] && q[1] === c[1]))
    })
    if (cut < 0) { // flat corners, or an outline that crosses itself
      cut = p.findIndex((b, i) => Math.abs(side(p[(i + p.length - 1) % p.length]!, b, p[(i + 1) % p.length]!)) <= 1e-9)
      if (cut < 0) cut = 0
      else { p.splice(cut, 1); continue }
    }
    out.push([p[(cut + p.length - 1) % p.length]!, p[cut]!, p[(cut + 1) % p.length]!])
    p.splice(cut, 1)
  }
  if (p.length === 3) out.push([p[0]!, p[1]!, p[2]!])
  return out
}

/** Builds one floor's ground, cut walls and window glass. Rooms with a glow value are lit. */
export function buildHouse(floor: Floor, glow: Map<string, number>, selected: string | null, look: Look): Mesh {
  const solid: number[] = [], glass: number[] = []
  const vertex = (to: number[], p: Vec3, n: Vec3, c: Vec3, g: number) => to.push(...p, ...n, ...c, g)
  const quad = (to: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, colour: Vec3, g = 0) => {
    for (const p of [a, b, c, a, c, d]) vertex(to, p, n, colour, g)
  }

  for (const room of floor.rooms) {
    const g = glow.get(room.id) ?? 0
    for (const t of triangulate(room.points))
      for (const [x, y] of t) vertex(solid, [x, 0, y], [0, 1, 0], room.id === selected && !g ? look.floorSelected : look.floors[room.type] ?? look.floor, g)
    room.points.forEach((a, i) => {
      const b = room.points[(i + 1) % room.points.length]!
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      quad(solid, [a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], -SLAB, b[1]], [a[0], -SLAB, a[1]], [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l], look.slab)
    })
  }

  for (const w of wallsOf(floor)) {
    if (w.kind === 'door') continue
    const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
    const d: Point = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l]
    const n: Point = [-d[1] * THICK / 2, d[0] * THICK / 2]
    // Whole walls reach past their ends, to fill the corners.
    const reach = (p: Point) => (w.kind === 'wall' && floor.rooms.some(r => r.points.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.09)) ? THICK / 2 - 0.001 : 0)
    const ra = reach(w.a), rb = reach(w.b)
    const a: Point = [w.a[0] - d[0] * ra, w.a[1] - d[1] * ra], b: Point = [w.b[0] + d[0] * rb, w.b[1] + d[1] * rb]
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const lit = (s: number) => { const r = roomAt(floor, [mid[0] + n[0] * 4 * s, mid[1] + n[1] * 4 * s]); return r ? glow.get(r.id) ?? 0 : 0 }
    const top = w.kind === 'window' ? SILL : CUT
    const at = (p: Point, s: number, y: number): Vec3 => [p[0] + n[0] * s, y, p[1] + n[1] * s]
    const u: Vec3 = [n[0] / (THICK / 2), 0, n[1] / (THICK / 2)]
    quad(solid, at(a, 1, -SLAB), at(b, 1, -SLAB), at(b, 1, top), at(a, 1, top), u, look.wall, lit(1))
    quad(solid, at(a, -1, -SLAB), at(b, -1, -SLAB), at(b, -1, top), at(a, -1, top), [-u[0], 0, -u[2]], look.wall, lit(-1))
    quad(solid, at(a, 1, -SLAB), at(a, -1, -SLAB), at(a, -1, top), at(a, 1, top), [-d[0], 0, -d[1]], look.wall)
    quad(solid, at(b, 1, -SLAB), at(b, -1, -SLAB), at(b, -1, top), at(b, 1, top), [d[0], 0, d[1]], look.wall)
    quad(solid, at(a, 1, top), at(b, 1, top), at(b, -1, top), at(a, -1, top), [0, 1, 0], w.kind === 'window' ? look.wall : look.cut)
    if (w.kind === 'window') {
      quad(glass, at(a, 0.2, SILL), at(b, 0.2, SILL), at(b, 0.2, CUT), at(a, 0.2, CUT), u, look.glass)
      quad(glass, at(a, 0.2, CUT), at(b, 0.2, CUT), at(b, -0.2, CUT), at(a, -0.2, CUT), [0, 1, 0], look.cut)
    }
  }
  return { solid: new Float32Array(solid), glass: new Float32Array(glass) }
}

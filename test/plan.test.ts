import assert from 'node:assert/strict'
import { test } from 'node:test'
import { area, bounds, carryOpenings, centre, contains, parsePlan, PlanError, snapFloor, wallsOf } from '../shared/plan.ts'
import type { Floor, Point } from '../shared/types.ts'
import { jpegSize, toDraft } from '../server/planner.ts'

const rect = (id: string, x: number, y: number, w: number, h: number) => ({ id, name: id, type: 'other' as const, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Point[] })
const length = (w: { a: Point; b: Point }) => Math.hypot(w.a[0] - w.b[0], w.a[1] - w.b[1])
const total = (f: Floor, kind: string) => wallsOf(f).filter(w => w.kind === kind).reduce((s, w) => s + length(w), 0)

test('two rooms that touch share one wall', () => {
  const f: Floor = { id: 'f', name: 'f', rooms: [rect('a', 0, 0, 4, 3), rect('b', 4, 0, 3, 3)], openings: [] }
  assert.ok(Math.abs(total(f, 'wall') - (7 + 7 + 3 * 3)) < 1e-9)
})

test('doors and windows cut the wall they are on, even when drawn slightly off it', () => {
  const f: Floor = {
    id: 'f', name: 'f', rooms: [rect('a', 0, 0, 4, 3), rect('b', 4, 0, 3, 3)],
    openings: [{ id: 'd', kind: 'door', a: [4.1, 1], b: [4.1, 1.9] }, { id: 'w', kind: 'window', a: [1, 0], b: [2.5, 0] }],
  }
  assert.ok(Math.abs(total(f, 'door') - 0.9) < 1e-9)
  assert.ok(Math.abs(total(f, 'window') - 1.5) < 1e-9)
  assert.ok(Math.abs(total(f, 'wall') - (23 - 2.4)) < 1e-9)
})

test('an opening away from every wall is ignored', () => {
  const f: Floor = { id: 'f', name: 'f', rooms: [rect('a', 0, 0, 4, 3)], openings: [{ id: 'd', kind: 'door', a: [2, 1.5], b: [3, 1.5] }] }
  assert.equal(total(f, 'door'), 0)
})

test('snapping closes the gap that a drawn wall leaves between rooms', () => {
  const f = snapFloor({ id: 'f', name: 'f', rooms: [rect('a', 0, 0, 3.9, 3), rect('b', 4.05, 0.05, 3, 2.98)], openings: [] })
  assert.equal(f.rooms[0]!.points[1]![0], f.rooms[1]!.points[0]![0])
  assert.equal(f.rooms[0]!.points[0]![1], f.rooms[1]!.points[0]![1])
})

test('the centre of an L-shaped room is inside it', () => {
  const l: Point[] = [[0, 0], [6, 0], [6, 1.5], [1.5, 1.5], [1.5, 6], [0, 6]]
  assert.ok(contains(l, centre(l)))
  assert.equal(area(l), 9 + 6.75)
})

test('doors and windows go along when their wall moves', () => {
  const before: Floor = {
    id: 'f', name: 'f', rooms: [rect('a', 0, 0, 4, 3), rect('b', 4, 0, 3, 3)],
    openings: [{ id: 'w', kind: 'window', a: [5, 0], b: [6, 0] }, { id: 'd', kind: 'door', a: [4, 1], b: [4, 1.8] }],
  }
  const after = carryOpenings(before, { ...before, rooms: [before.rooms[0]!, rect('b', 6, 1, 3, 3)] })
  assert.deepEqual(after.openings[0], { id: 'w', kind: 'window', a: [7, 1], b: [8, 1] })
  assert.deepEqual(after.openings[1], before.openings[1]) // room a still has this wall
})

test('bad plans are refused', () => {
  const floor = (rooms: unknown) => ({ floors: [{ id: 'f', name: 'f', rooms, openings: [] }] })
  for (const bad of [null, {}, floor([{ id: 'a', points: [[0, 0], [1, 1]] }]), floor([{ id: 'a', points: [[0, 0], [NaN, 0], [1, 1]] }]),
    floor([rect('a', 0, 0, 2, 2), rect('a', 2, 0, 2, 2)]), floor([rect('<b>', 0, 0, 2, 2)]), floor([rect('a', 0, 0, 9e9, 2)])])
    assert.throws(() => parsePlan(bad), PlanError)
})

test("Claude's pixels become metres that start at zero", () => {
  const c = (x: number, y: number) => ({ x, y })
  const { floor, measured } = toDraft({
    is_floor_plan: true, problem: '', scale: { units: 100, metres: 1, measured: true },
    rooms: [
      { name: 'Kitchen', type: 'kitchen', corners: [c(200, 100), c(600, 100), c(600, 400), c(200, 400)] },
      { name: 'Duct', type: 'other', corners: [c(900, 100), c(930, 100), c(930, 130), c(900, 130)] },
      { name: 'Hall', type: 'hall', corners: [c(610, 100), c(900, 100), c(900, 400), c(610, 400)] },
    ],
    openings: [{ kind: 'door', from: c(605, 200), to: c(605, 290) }],
  }, 'Ground floor')
  assert.equal(measured, true)
  assert.deepEqual(floor.rooms[0]!.points[0], [0, 0])
  assert.ok(wallsOf(floor).some(w => w.kind === 'door'))
  assert.throws(() => toDraft({ is_floor_plan: false, problem: 'This is a cat.', scale: { units: 1, metres: 1, measured: false }, rooms: [], openings: [] }, 'x'), /cat/)
})

test('only JPEG data has a size', () => {
  assert.equal(jpegSize(Buffer.from('not an image at all')), null)
  assert.deepEqual(jpegSize(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 100, 1, 44, 3, 0, 0, 0, 0])), { width: 300, height: 100 })
})

test('the bounds of a floor cover all of its rooms', () => {
  assert.deepEqual(bounds({ id: 'f', name: 'f', rooms: [rect('a', 1, 2, 4, 3), rect('b', 5, 0, 3, 3)], openings: [] }), { x0: 1, y0: 0, x1: 8, y1: 5 })
  // An empty floor still gets an area to draw in.
  assert.deepEqual(bounds({ id: 'f', name: 'f', rooms: [], openings: [] }), { x0: 0, y0: 0, x1: 10, y1: 8 })
})

test('missing names and unknown room types get defaults', () => {
  const room = { ...rect('a', 0, 0, 2, 2), name: '  ', type: 'ballroom' }
  const floor = parsePlan({ floors: [{ id: 'f', rooms: [room], openings: [] }] }).floors[0]!
  assert.equal(floor.name, 'Floor 1')
  assert.equal(floor.rooms[0]!.name, 'Room')
  assert.equal(floor.rooms[0]!.type, 'other')
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ends, hang, rescale, setLength, sideOf } from '../prototype/geometry.ts'
import type { Draft } from '../prototype/geometry.ts'

const draft = (): Draft => ({
  scale: 0.01,
  rooms: [
    { id: 'a', name: 'A', type: 'living', points: [[0, 0], [4, 0], [4, 3], [0, 3]] },
    { id: 'b', name: 'B', type: 'kitchen', points: [[4, 0], [7, 0], [7, 3], [4, 3]] },
  ],
  openings: [{ id: 'd', kind: 'door', a: [4, 1], b: [4, 1.8] }],
  radiators: [{ id: 'r', roomId: 'a', side: 0, at: 0.5, width: 1 }],
})

test('one known length sets the scale of everything drawn', () => {
  const d = rescale(draft(), 400, 8)
  assert.equal(d.scale, 0.02)
  assert.deepEqual(d.rooms[1]!.points[1], [14, 0])
})

test('an exact length moves the shared wall, with its door and radiators', () => {
  const d = setLength(draft(), 'a', 0, 4.5)
  assert.ok(typeof d !== 'string')
  assert.equal(sideOf(d.rooms[0]!, 0).length, 4.5)
  assert.equal(sideOf(d.rooms[1]!, 0).length, 2.5)
  assert.equal(d.openings[0]!.a[0], 4.5)
  assert.deepEqual(ends(d.rooms[0]!, d.radiators[0]!), [[1.75, 0], [2.75, 0]])
})

test('a length that would swallow the room next to it is refused', () => {
  assert.equal(setLength(draft(), 'a', 0, 7.2), 'That would leave no space for B.')
})

test('a radiator hangs on the nearest wall, but not across a door', () => {
  const d = draft(), room = d.rooms[0]!
  const r = hang(d, { id: 'n', width: 1 }, room, [2, 2.8])
  assert.ok(typeof r !== 'string' && r.side === 2)
  assert.equal(hang(d, { id: 'n', width: 1 }, room, [3.9, 1.4]), 'There is a door there.')
})

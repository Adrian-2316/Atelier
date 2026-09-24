import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summary } from '../shared/devices.ts'

test('a device is summed up in one short line', () => {
  // Brightness is only mentioned for lights that can be dimmed.
  assert.equal(summary('light', { online: true, on: true, dimmable: true, brightness: 40 }), 'On, 40%')
  assert.equal(summary('light', { online: true, on: true, dimmable: false, brightness: 40 }), 'On')
  assert.equal(summary('cover', { online: true, position: 40 }), '40% open')
  assert.equal(summary('lock', { online: true, locked: false }), 'Unlocked')
  // Offline wins over whatever was last reported.
  assert.equal(summary('light', { online: false, on: true }), 'Offline')
})

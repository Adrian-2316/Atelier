import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkCommand, CommandError, describe, isActive, summary } from '../shared/devices.ts'

test('a device is summed up in one short line', () => {
  // Brightness is only mentioned for lights that can be dimmed.
  assert.equal(summary('light', { online: true, on: true, dimmable: true, brightness: 40 }), 'On, 40%')
  assert.equal(summary('light', { online: true, on: true, dimmable: false, brightness: 40 }), 'On')
  assert.equal(summary('cover', { online: true, position: 40 }), '40% open')
  assert.equal(summary('lock', { online: true, locked: false }), 'Unlocked')
  // Offline wins over whatever was last reported.
  assert.equal(summary('light', { online: false, on: true }), 'Offline')
})

test('commands are rounded to whole percentages, and refused for offline devices', () => {
  const lamp = { name: 'Lamp', kind: 'light' as const, state: { online: true, on: false, dimmable: true } }
  assert.deepEqual(checkCommand(lamp, { type: 'brightness', value: 33.6 }), { type: 'brightness', value: 34 })
  // Zero is not a brightness: turning a light off is a power command.
  assert.throws(() => checkCommand(lamp, { type: 'brightness', value: 0 }), CommandError)
  assert.throws(() => checkCommand({ ...lamp, state: { ...lamp.state, online: false } }, { type: 'power', on: true }), /Lamp is offline/)
})

test('only things worth a glance count as active', () => {
  assert.equal(isActive({ kind: 'light', state: { online: true, on: true } }), true)
  assert.equal(isActive({ kind: 'lock', state: { online: true, locked: false } }), true)
  assert.equal(isActive({ kind: 'contact', state: { online: true, open: true } }), true)
  // Heating is normally on, so it is left out.
  assert.equal(isActive({ kind: 'boiler', state: { online: true, on: true } }), false)
  // Nothing is known about an offline device.
  assert.equal(isActive({ kind: 'light', state: { online: false, on: true } }), false)
})

test('commands are described in words', () => {
  assert.equal(describe('Lamp', { type: 'power', on: false }), 'Turn Lamp off')
  assert.equal(describe('Boiler', { type: 'temperature', value: 55 }), 'Set Boiler to 55°C')
  // The two ends of a cover's travel have their own words.
  assert.equal(describe('Blinds', { type: 'position', value: 0 }), 'Close Blinds')
  assert.equal(describe('Blinds', { type: 'position', value: 100 }), 'Open Blinds')
  assert.equal(describe('Blinds', { type: 'position', value: 25 }), 'Open Blinds to 25%')
})

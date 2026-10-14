import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyCommand, freshState } from '../server/simulator.ts'

test('a command to a simulated light leaves the old state alone', () => {
  const before = freshState('light')
  const after = applyCommand('light', before, { type: 'brightness', value: 100 })
  // Setting a brightness also switches the light on.
  assert.equal(after.on, true)
  assert.equal(after.info!.Power, '9 W')
  assert.equal(before.on, false)
  assert.equal(before.info!.Power, '0 W')
})

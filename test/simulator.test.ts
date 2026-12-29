import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyCommand, freshState, step } from '../server/simulator.ts'

test('a command to a simulated light leaves the old state alone', () => {
  const before = freshState('light')
  const after = applyCommand('light', before, { type: 'brightness', value: 100 })
  // Setting a brightness also switches the light on.
  assert.equal(after.on, true)
  assert.equal(after.info!.Power, '9 W')
  assert.equal(before.on, false)
  assert.equal(before.info!.Power, '0 W')
})

test('simulated heating drifts towards its target, and cools when off', () => {
  const on = freshState('thermostat')
  assert.ok(step({ kind: 'thermostat', state: on }, 60).current! > on.current!)
  assert.ok(step({ kind: 'thermostat', state: { ...on, on: false } }, 60).current! < on.current!)
  // A device without a temperature is returned as it is.
  const lamp = freshState('light')
  assert.equal(step({ kind: 'light', state: lamp }, 60), lamp)
})

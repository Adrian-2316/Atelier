import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toCommand } from '../server/assistant.ts'

test("the assistant's actions become ordinary commands", () => {
  assert.deepEqual(toCommand('turn_on', null), { type: 'power', on: true })
  assert.deepEqual(toCommand('set_position', 50), { type: 'position', value: 50 })
  assert.deepEqual(toCommand('unlock', null), { type: 'lock', locked: false })
  // A name outside the list is an error, not a guess.
  assert.throws(() => toCommand('explode', null), /no action called explode/)
})

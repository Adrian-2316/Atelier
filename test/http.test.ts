import assert from 'node:assert/strict'
import type { IncomingMessage } from 'node:http'
import { test } from 'node:test'
import { cookie } from '../server/http.ts'

test('one cookie is picked out of the header', () => {
  const req = { headers: { cookie: 'theme=dark; atelier_session=abc=def' } } as IncomingMessage
  // Only the first "=" separates the name from the value.
  assert.equal(cookie(req, 'atelier_session'), 'abc=def')
  assert.equal(cookie(req, 'missing'), undefined)
  assert.equal(cookie({ headers: {} } as IncomingMessage, 'theme'), undefined)
})

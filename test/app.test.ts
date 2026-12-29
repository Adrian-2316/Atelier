import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fake, start } from './helpers.ts'

const KEY = 'sk-ant-test-0123456789'
const text = (t: string) => ({ body: { stop_reason: 'end_turn', content: [{ type: 'text', text: t }] } })
const use = (name: string, input: unknown, id = 'tu_1') => ({ body: { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id, name, input }] } })

test('only someone with the setup code can claim the home, and only once', async () => {
  const app = await start()
  try {
    assert.equal((await app.call('GET', '/api/home')).status, 401)
    assert.equal((await app.call('POST', '/api/setup', { code: '00000000', name: 'Eve', password: 'long enough password' })).status, 403)
    assert.equal((await app.call('POST', '/api/setup', { code: '12345678', name: 'Ada', password: 'short' })).status, 400)
    assert.equal((await app.signIn()).status, 200)
    assert.equal((await app.call('GET', '/api/home')).status, 200)
    assert.equal((await app.signIn()).status, 409)
    await app.call('POST', '/api/logout', {})
    assert.equal((await app.call('GET', '/api/home')).status, 401)
  } finally { app.close() }
})

test('guessing passwords is slowed down', async () => {
  const app = await start()
  try {
    await app.signIn()
    app.forget()
    for (let i = 0; i < 5; i++) assert.equal((await app.call('POST', '/api/login', { name: 'Ada', password: 'wrong' })).status, 401)
    assert.equal((await app.call('POST', '/api/login', { name: 'Ada', password: 'correct horse' })).status, 429)
  } finally { app.close() }
})

test('sending many guesses at once, or faking addresses, does not get around that', async () => {
  const app = await start({ behindProxy: true })
  try {
    await app.signIn()
    app.forget()
    const tries = await Promise.all(Array.from({ length: 80 }, (_, i) => app.call('POST', '/api/login', { name: 'Ada', password: 'wrong' }, { 'x-forwarded-for': `10.0.0.${i % 60}` })))
    assert.equal(tries.filter(r => r.status === 401).length, 30)
  } finally { app.close() }
})

test('devices stay in their rooms when the plan is resized', async () => {
  const app = await start()
  try {
    await app.signIn()
    await app.call('POST', '/api/home/sample', {})
    const before = (await app.call('GET', '/api/home')).body
    const plan = structuredClone(before.plan)
    for (const r of plan.floors[0].rooms) r.points = r.points.map(([x, y]: number[]) => [x! * 1.5, y! * 1.5])
    await app.call('PUT', '/api/plan', plan)
    const after = (await app.call('GET', '/api/home')).body
    assert.deepEqual(after.devices.map((d: any) => d.roomId), before.devices.map((d: any) => d.roomId))
    assert.ok(Math.abs(after.devices[0].position[0] - before.devices[0].position[0] * 1.5) < 0.02)
  } finally { app.close() }
})

test('a steady value is still recorded', async () => {
  const app = await start()
  try {
    await app.signIn()
    const { body: d } = await app.call('POST', '/api/devices', { source: 'simulated', kind: 'sensor', name: 'Damp' })
    const { devices } = app.server
    devices.db.prepare('update readings set at = at - 7200000').run()
    devices.lastReading.get(d.id)!.at -= 7_200_000
    devices.simulate()
    assert.equal(devices.history(d.id, 1).length, 1)
  } finally { app.close() }
})

test('requests from other sites, and files outside the app, are refused', async () => {
  const app = await start()
  try {
    await app.signIn()
    assert.equal((await app.call('PATCH', '/api/home', { name: 'x' }, { origin: 'https://evil.example' })).status, 403)
    assert.equal((await fetch(app.base + '/api/home', { method: 'PATCH', body: '{}' })).status, 401)
    assert.equal((await fetch(app.base + '/..%2f..%2fetc%2fpasswd')).status, 404)
    assert.equal((await fetch(app.base + '/%E0%A4%A')).status, 400)
  } finally { app.close() }
})

test('the API key is encrypted, and never sent back', async () => {
  const app = await start()
  try {
    await app.signIn()
    const { body } = await app.call('PUT', '/api/settings', { anthropicKey: KEY })
    assert.equal(body.ai, true)
    assert.ok(!JSON.stringify(body).includes(KEY))
    app.server.devices.db.exec('pragma wal_checkpoint(truncate)')
    assert.ok(!readFileSync(join(app.dataDir, 'home.db')).includes(KEY))
  } finally { app.close() }
})

test('the sample home works, and commands are checked', async () => {
  const app = await start()
  try {
    await app.signIn()
    await app.call('POST', '/api/home/sample', {})
    const home = (await app.call('GET', '/api/home')).body
    const find = (n: string) => home.devices.find((d: any) => d.name === n)
    assert.equal(find('Boiler').roomId, 'utility')
    const send = (n: string, c: unknown) => app.call('POST', `/api/devices/${find(n).id}/command`, c)
    assert.equal((await send('Ceiling light', { type: 'brightness', value: 30 })).body.state.on, true)
    for (const [n, c] of [['Ceiling light', { type: 'brightness', value: 900 }], ['Boiler', { type: 'temperature', value: null }], ['Humidity', { type: 'power', on: true }], ['Front door', { type: 'lock' }]] as const)
      assert.equal((await send(n, c)).status, 400)
    const before = find('Thermostat').state.current
    for (let i = 0; i < 200; i++) app.server.devices.simulate()
    assert.ok(app.server.devices.get(find('Thermostat').id).state.current! > before)
    assert.equal((await app.call('GET', `/api/devices/${find('Boiler').id}/history?hours=1`)).body.length, 1)

    // Swap the plan: devices go to whatever room is now under them, or to none.
    await app.call('PUT', '/api/plan', { floors: [{ id: 'sample', name: 'G', openings: [], rooms: [{ id: 'one', name: 'One', type: 'other', points: [[0, 0], [6, 0], [6, 9], [0, 9]] }] }] })
    const after = (await app.call('GET', '/api/home')).body.devices
    assert.equal(after.find((d: any) => d.name === 'Ceiling light').roomId, 'one')
    assert.equal(after.find((d: any) => d.name === 'Boiler').roomId, null)
  } finally { app.close() }
})

test('the assistant changes ordinary devices, and waits before it unlocks a door', async () => {
  let script: { status?: number; body: unknown }[] = []
  const api = await fake(() => script.shift() ?? text('Done.'))
  const app = await start({ anthropicUrl: api.url })
  try {
    await app.signIn()
    assert.equal((await app.call('POST', '/api/chat', { text: 'hi' })).status, 409)
    await app.call('POST', '/api/home/sample', {})
    await app.call('PUT', '/api/settings', { anthropicKey: KEY })
    const devices = (await app.call('GET', '/api/home')).body.devices
    const id = (n: string) => devices.find((d: any) => d.name === n).id
    const state = (n: string) => app.server.devices.get(id(n)).state

    script = [use('get_home', {}), use('control_device', { device_id: id('Kitchen light'), action: 'turn_on', value: null }), text('The kitchen light is on.')]
    const chat = await app.call('POST', '/api/chat', { text: 'Kitchen light on' })
    assert.equal(chat.body.at(-1).text, 'The kitchen light is on.')
    assert.equal(state('Kitchen light').on, true)
    const last = api.calls.at(-1)!
    assert.equal(last.headers['x-api-key'], KEY)
    assert.equal(last.body.messages[1].content[0].type, 'thinking') // passed back unchanged

    for (const [name, action, value] of [['Front door', 'unlock', null], ['Fridge plug', 'turn_off', null], ['Boiler', 'set_temperature', 68]] as const) {
      const was = JSON.stringify(state(name).locked ?? state(name).target ?? state(name).on)
      script = [use('control_device', { device_id: id(name), action, value }), text('Please approve it.')]
      await app.call('POST', '/api/chat', { text: 'go' })
      assert.match(api.calls.at(-1)!.body.messages.at(-1).content[0].content, /Waiting/)
      assert.equal(JSON.stringify(state(name).locked ?? state(name).target ?? state(name).on), was)
    }
    const approvals = (await app.call('GET', '/api/home')).body.approvals
    assert.equal(approvals.length, 3)
    const door = approvals.find((a: any) => a.label === 'Unlock Front door')
    const twice = await Promise.all([app.call('POST', `/api/approvals/${door.id}`, { approve: true }), app.call('POST', `/api/approvals/${door.id}`, { approve: true })])
    assert.deepEqual(twice.map(r => r.status).sort(), [200, 404])
    assert.equal(state('Front door').locked, false)
    const boiler = approvals.find((a: any) => a.deviceId === id('Boiler'))
    await app.call('POST', `/api/approvals/${boiler.id}`, { approve: false })
    assert.equal(state('Boiler').target, 55)

    script = [{ status: 401, body: { error: { message: 'bad key' } } }]
    assert.match((await app.call('POST', '/api/chat', { text: 'again' })).body.at(-1).error, /API key/)
    assert.equal(app.server.assistant.busy, false)
  } finally { app.close(); api.close() }
})

test('a tool that fails, or does not exist, is reported to the model', async () => {
  let script: unknown[] = []
  const api = await fake(() => (script.shift() as any) ?? text('Sorry.'))
  const app = await start({ anthropicUrl: api.url })
  try {
    await app.signIn()
    await app.call('PUT', '/api/settings', { anthropicKey: KEY })
    script = [use('control_device', { device_id: 'nope', action: 'turn_on', value: null }), use('launch', {}, 'tu_2')]
    await app.call('POST', '/api/chat', { text: 'x' })
    const results = api.calls.at(-1)!.body.messages.flatMap((m: any) => m.content).filter((b: any) => b.type === 'tool_result')
    assert.deepEqual(results.map((r: any) => r.is_error), [true, true])
  } finally { app.close(); api.close() }
})

test('a plan can be read from a description', async () => {
  const c = (x: number, y: number) => ({ x, y })
  const api = await fake(() => text(JSON.stringify({
    is_floor_plan: true, problem: '', scale: { units: 100, metres: 1, measured: true }, openings: [],
    rooms: [{ name: 'Studio', type: 'living', corners: [c(0, 0), c(500, 0), c(500, 400), c(0, 400)] }],
  })))
  const app = await start({ anthropicUrl: api.url })
  try {
    await app.signIn()
    await app.call('PUT', '/api/settings', { anthropicKey: KEY })
    const { body } = await app.call('POST', '/api/plan/read', { notes: 'One room, 5 by 4 metres' })
    assert.deepEqual(body.floor.rooms[0].points[2], [5, 4])
    assert.equal((await app.call('GET', '/api/home')).body.plan.floors.length, 0) // a draft is not saved
    assert.equal((await app.call('POST', '/api/plan/read', {})).status, 400)
    assert.equal((await app.call('POST', '/api/plan/read', { image: Buffer.from('nope').toString('base64') })).status, 400)
  } finally { app.close(); api.close() }
})

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { openDb } from '../server/db.ts'
import { Devices } from '../server/devices.ts'
import { start } from './helpers.ts'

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

test('a database from a version with the assistant still opens, without the API key and the chat', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'old-'))
  try {
    const old = new DatabaseSync(join(dir, 'home.db'))
    old.exec(`
      create table settings (key text primary key, value text not null);
      insert into settings values ('home_name', 'Casa'), ('anthropic_key', 'x'), ('chat_model', 'x'), ('plan_model', 'x');
      create table devices (
        id text primary key, source text not null, external_id text, name text not null, kind text not null,
        floor_id text, room_id text, x real, y real, ask_first integer not null default 0, state text not null,
        unique (source, external_id)
      );
      insert into devices values ('d1', 'simulated', null, 'Plug', 'switch', null, null, null, null, 1, '{"online":true,"on":false}');
      create table chat (id integer primary key, role text not null, content text not null);
      create table approvals (id text primary key, device_id text not null references devices(id) on delete cascade);
      insert into approvals values ('a1', 'd1');
    `)
    old.close()
    const db = openDb(dir)
    try {
      assert.deepEqual(db.prepare('select key from settings').all().map(r => r.key), ['home_name'])
      assert.deepEqual(db.prepare("select name from sqlite_master where name in ('chat', 'approvals')").all(), [])
      const devices = new Devices(db, () => ({ floors: [] }), () => {}, () => {})
      devices.edit('d1', { name: 'Fridge' })
      await devices.add({ source: 'simulated', kind: 'light', name: 'Lamp' })
      assert.deepEqual(db.prepare('select name from devices order by rowid').all().map(r => r.name), ['Fridge', 'Lamp'])
    } finally { db.close() }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanUrl, fromEntity, toService } from '../server/home-assistant.ts'
import { fake, start } from './helpers.ts'

const entities = () => [
  { entity_id: 'water_heater.boiler', state: 'eco', attributes: { friendly_name: 'Boiler', current_temperature: 52, temperature: 55, min_temp: 30, max_temp: 65, flow_pressure: 1.4, access_token: 'private' } },
  { entity_id: 'light.kitchen', state: 'on', attributes: { friendly_name: 'Kitchen', brightness: 128, supported_color_modes: ['brightness'] } },
  { entity_id: 'light.porch', state: 'off', attributes: { friendly_name: 'Porch', supported_color_modes: ['onoff'] } },
  { entity_id: 'sensor.outside', state: 'unavailable', attributes: { unit_of_measurement: '°C' } },
  { entity_id: 'automation.night', state: 'on', attributes: {} },
]

test('entities become devices', () => {
  const [boiler, kitchen, porch, outside, automation] = entities().map(e => fromEntity(e))
  assert.equal(boiler!.kind, 'boiler')
  assert.equal(boiler!.state.current, 52)
  assert.equal(boiler!.state.info!['Flow pressure'], 1.4)
  assert.ok(!JSON.stringify(boiler).includes('private'))
  assert.equal(kitchen!.state.brightness, 50)
  assert.equal(porch!.state.dimmable, false)
  assert.equal(outside!.state.online, false)
  assert.equal(automation, null)
})

test('commands become services', () => {
  const s = { online: true }
  assert.deepEqual(toService('light.a', { type: 'brightness', value: 40 }, s), { domain: 'light', service: 'turn_on', data: { entity_id: 'light.a', brightness_pct: 40 } })
  assert.equal(toService('cover.a', { type: 'position', value: 100 }, { ...s, positionable: false }).service, 'open_cover')
  assert.equal(toService('cover.a', { type: 'position', value: 30 }, { ...s, positionable: true }).service, 'set_cover_position')
  assert.equal(toService('lock.a', { type: 'lock', locked: false }, s).service, 'unlock')
})

test('only web addresses are accepted', () => {
  assert.equal(cleanUrl(' http://homeassistant.local:8123/ '), 'http://homeassistant.local:8123')
  for (const bad of ['homeassistant.local', 'file:///etc/passwd', 'http://a:b@c']) assert.throws(() => cleanUrl(bad))
})

test('connects, adds a device, controls it, and notices when it goes away', async () => {
  const state = entities()
  let up = true
  const ha = await fake((path, body, headers) => {
    if (headers.authorization !== 'Bearer good-token-123') return { status: 401, body: {} }
    if (!up) return { status: 500, body: {} }
    if (path === '/api/config') return { body: { unit_system: { temperature: '°C' } } }
    if (path === '/api/states') return { body: state }
    if (path === '/api/services/water_heater/set_temperature') { state[0]!.attributes.temperature = body.temperature; return { body: [] } }
    return { status: 404, body: {} }
  })
  const app = await start()
  try {
    await app.signIn()
    const wrong = await app.call('PUT', '/api/settings', { homeAssistant: { url: ha.url, token: 'wrong-token-123' } })
    assert.equal(wrong.status, 502)
    assert.match(wrong.body.error, /token/)
    assert.equal((await app.call('GET', '/api/home')).body.status.homeAssistant.configured, false)

    const saved = await app.call('PUT', '/api/settings', { homeAssistant: { url: ha.url, token: 'good-token-123' } })
    assert.equal(saved.body.homeAssistant.connected, true)
    assert.ok(!JSON.stringify(saved.body).includes('good-token'))
    app.server.devices.db.exec('pragma wal_checkpoint(truncate)')
    assert.ok(!readFileSync(join(app.dataDir, 'home.db')).includes('good-token')) // encrypted

    assert.equal((await app.call('GET', '/api/devices/discover')).body.length, 4)
    const { body: boiler } = await app.call('POST', '/api/devices', { source: 'home-assistant', externalId: 'water_heater.boiler' })
    assert.equal(boiler.state.current, 52)
    assert.equal((await app.call('POST', `/api/devices/${boiler.id}/command`, { type: 'temperature', value: 60 })).body.state.target, 60)
    assert.equal((await app.call('POST', `/api/devices/${boiler.id}/command`, { type: 'temperature', value: 90 })).status, 400)

    up = false
    await app.server.devices.poll()
    const home = (await app.call('GET', '/api/home')).body
    assert.equal(home.devices[0].state.online, false)
    assert.equal(home.status.homeAssistant.connected, false)
    assert.equal((await app.call('POST', `/api/devices/${boiler.id}/command`, { type: 'temperature', value: 50 })).status, 400)
  } finally { app.close(); ha.close() }
})

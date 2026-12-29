import type { Command, DeviceKind, DeviceState, Discovered } from '../shared/types.ts'

export interface Entity {
  entity_id: string
  state: string
  attributes: Record<string, unknown>
}

const KINDS: Record<string, DeviceKind> = {
  light: 'light', switch: 'switch', input_boolean: 'switch', climate: 'thermostat', water_heater: 'boiler', sensor: 'sensor',
  binary_sensor: 'contact', cover: 'cover', lock: 'lock', fan: 'fan', media_player: 'media',
}
const OPENING_CLASSES = new Set(['door', 'garage_door', 'opening', 'window'])
/** Shown elsewhere, of no use to a person, or private (camera and media pictures carry access tokens). */
const HIDDEN = /token|picture|password|secret|code|supported_|icon|friendly_name|_list$|_modes$|^brightness$|^temperature$|^current_temperature$|^min_|^max_|target_temp|^unit_of|^restored$|^editable$|state_class|attribution|^id$|_id$|^options$|color|^effect/i

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const label = (key: string) => { const s = key.replace(/_/g, ' '); return s[0]!.toUpperCase() + s.slice(1) }

/** Translates one Home Assistant entity, or returns null for kinds that Atelier Home doesn't handle. */
export function fromEntity(e: Entity, temperatureUnit = '°C'): Discovered | null {
  const domain = e.entity_id.split('.')[0]!
  const kind = KINDS[domain]
  const a = e.attributes ?? {}
  if (!kind) return null
  if (domain === 'binary_sensor' && !OPENING_CLASSES.has(String(a.device_class))) {
    return {
      externalId: e.entity_id, name: String(a.friendly_name ?? e.entity_id).slice(0, 60), kind: 'sensor',
      state: { online: online(e), value: e.state === 'on' ? 'Yes' : 'No', info: info(a) },
    }
  }
  const state: DeviceState = { online: online(e), info: info(a) }
  switch (kind) {
    case 'light': {
      const modes = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : []
      state.on = e.state === 'on'
      state.dimmable = modes.some(m => m !== 'onoff' && m !== 'unknown')
      const level = num(a.brightness)
      if (level !== undefined) state.brightness = Math.max(1, Math.round((level / 255) * 100))
      break
    }
    case 'thermostat':
    case 'boiler':
      state.on = e.state !== 'off'
      state.current = num(a.current_temperature)
      state.target = num(a.temperature)
      state.min = num(a.min_temp)
      state.max = num(a.max_temp)
      state.unit = temperatureUnit
      state.info = { ...state.info, Mode: label(e.state) }
      break
    case 'sensor': {
      const parsed = e.state.trim() === '' ? NaN : Number(e.state)
      state.value = Number.isFinite(parsed) ? parsed : e.state.slice(0, 80)
      if (typeof a.unit_of_measurement === 'string') state.unit = a.unit_of_measurement
      break
    }
    case 'contact': state.open = e.state === 'on'; break
    case 'cover':
      if (typeof a.device_class === 'string') state.category = a.device_class.slice(0, 40)
      state.position = num(a.current_position) ?? (e.state === 'closed' ? 0 : 100)
      state.positionable = ((num(a.supported_features) ?? 0) & 4) !== 0
      break
    case 'lock': state.locked = e.state === 'locked'; break
    default: state.on = e.state !== 'off' && e.state !== 'standby'
  }
  return { externalId: e.entity_id, name: String(a.friendly_name ?? e.entity_id).slice(0, 60), kind, state: JSON.parse(JSON.stringify(state)) }
}

const online = (e: Entity) => e.state !== 'unavailable' && e.state !== 'unknown'

function info(a: Record<string, unknown>) {
  const out: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(a)) {
    if (Object.keys(out).length >= 16) break
    if (HIDDEN.test(key)) continue
    if (typeof value === 'number' || typeof value === 'boolean') out[label(key)] = value
    else if (typeof value === 'string' && value) out[key === 'device_class' ? 'Type' : label(key)] = value.slice(0, 80)
  }
  return out
}

/** The Home Assistant service that carries out a command. */
export function toService(entityId: string, c: Command, state: DeviceState): { domain: string; service: string; data: Record<string, unknown> } {
  const domain = entityId.split('.')[0]!
  const data = { entity_id: entityId }
  switch (c.type) {
    case 'power': return { domain, service: c.on ? 'turn_on' : 'turn_off', data }
    case 'brightness': return { domain, service: 'turn_on', data: { ...data, brightness_pct: c.value } }
    case 'temperature': return { domain, service: 'set_temperature', data: { ...data, temperature: c.value } }
    case 'position':
      if (state.positionable) return { domain, service: 'set_cover_position', data: { ...data, position: c.value } }
      return { domain, service: c.value > 0 ? 'open_cover' : 'close_cover', data }
    case 'lock': return { domain, service: c.locked ? 'lock' : 'unlock', data }
  }
}

export class HomeAssistantError extends Error {}

/** Checks a typed address and drops any query, fragment and trailing slashes. */
export function cleanUrl(input: string): string {
  let url: URL
  try { url = new URL(input.trim()) } catch { throw new HomeAssistantError('Enter the full address, such as http://homeassistant.local:8123') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new HomeAssistantError('The address must start with http:// or https://')
  return url.origin + url.pathname.replace(/\/+$/, '')
}

export class HomeAssistant {
  url: string
  token: string
  unit: string | null = null
  constructor(url: string, token: string) { this.url = url; this.token = token }

  /** Sends one request to the REST API: a GET without a body, a POST with one. */
  async call(path: string, body?: unknown): Promise<unknown> {
    let res: Response
    try {
      res = await fetch(`${this.url}/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error', // never carry the token to another address
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      throw new HomeAssistantError(`Home Assistant didn't answer at ${this.url}. Check that it's on and that this address is right.`)
    }
    if (res.status === 401 || res.status === 403) throw new HomeAssistantError('Home Assistant rejected the access token. Create a new one in your Home Assistant profile.')
    if (!res.ok) throw new HomeAssistantError(`Home Assistant answered with error ${res.status}.`)
    try { return await res.json() } catch { throw new HomeAssistantError(`${this.url} answered, but it doesn't look like Home Assistant.`) }
  }

  async discover(): Promise<Discovered[]> {
    if (!this.unit) {
      const config = (await this.call('config')) as { unit_system?: { temperature?: string } }
      this.unit = config?.unit_system?.temperature ?? '°C'
    }
    const states = await this.call('states')
    if (!Array.isArray(states)) throw new HomeAssistantError(`${this.url} answered, but it doesn't look like Home Assistant.`)
    return (states as Entity[]).filter(e => typeof e?.entity_id === 'string' && typeof e.state === 'string').map(e => fromEntity(e, this.unit!)).filter(d => d !== null)
  }

  async command(entityId: string, c: Command, state: DeviceState) {
    const { domain, service, data } = toService(entityId, c, state)
    await this.call(`services/${domain}/${service}`, data)
  }
}

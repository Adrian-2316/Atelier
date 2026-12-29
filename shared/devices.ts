import type { Command, Device, DeviceState } from './types.ts'

export class CommandError extends Error {}

/** What a person can do with a device, given what it reports. */
export function abilities(device: Pick<Device, 'kind' | 'state'>) {
  const { kind, state } = device
  return {
    power: ['light', 'switch', 'thermostat', 'boiler', 'fan', 'media'].includes(kind) && state.on !== undefined,
    brightness: kind === 'light' && state.dimmable === true,
    temperature: (kind === 'thermostat' || kind === 'boiler') && state.target !== undefined,
    position: kind === 'cover',
    lock: kind === 'lock',
  }
}

/** Checks a command that came from outside. Every command goes through here: buttons, the assistant and approvals. */
export function checkCommand(device: Pick<Device, 'kind' | 'state' | 'name'>, input: unknown): Command {
  const c = input as Partial<Record<string, unknown>> | null
  const can = abilities(device)
  const number = (min: number, max: number, unit: string) => {
    if (typeof c?.value !== 'number' || !Number.isFinite(c.value)) throw new CommandError('That needs a number.')
    if (c.value < min || c.value > max) throw new CommandError(`${device.name} accepts ${min} to ${max}${unit}.`)
    return c.value
  }
  if (!device.state.online) throw new CommandError(`${device.name} is offline.`)
  if (c?.type === 'power' && can.power && typeof c.on === 'boolean') return { type: 'power', on: c.on }
  if (c?.type === 'brightness' && can.brightness) return { type: 'brightness', value: Math.round(number(1, 100, '%')) }
  if (c?.type === 'temperature' && can.temperature) {
    const { min, max, unit = '°C' } = device.state
    return { type: 'temperature', value: number(min ?? 5, max ?? 30, unit) }
  }
  if (c?.type === 'position' && can.position) {
    const value = Math.round(number(0, 100, '%'))
    if (device.state.positionable === false && value !== 0 && value !== 100) throw new CommandError(`${device.name} can only open or close.`)
    return { type: 'position', value }
  }
  if (c?.type === 'lock' && can.lock && typeof c.locked === 'boolean') return { type: 'lock', locked: c.locked }
  throw new CommandError(`${device.name} can't do that.`)
}

const celsius = (value: number, unit?: string) => (unit === '°F' ? ((value - 32) * 5) / 9 : value)

/** Covers that let in light, not people. */
const HARMLESS_COVERS = new Set(['blind', 'shade', 'curtain', 'shutter', 'awning'])
/** A garage relay often looks like a plain switch, so its name is the only hint. English and Spanish. */
const WAY_IN = /garage|gate|door|lock|garaje|port[oó]n|puerta|portal|cancela|cochera|cerradura/i

/** Why the assistant must ask a person first, or null when it can go ahead. When a device doesn't say what it is, it asks. */
export function approvalReason(device: Device, command: Command): string | null {
  const { kind, state } = device
  const wayIn = WAY_IN.test(`${device.name} ${device.externalId ?? ''}`)
  if (device.askFirst) return 'You asked to confirm changes to this device.'
  if (command.type === 'lock' && !command.locked) return 'This unlocks a door.'
  if (command.type === 'position' && command.value > 0 && (wayIn || !HARMLESS_COVERS.has(state.category ?? ''))) return 'This may open a way into your home.'
  if (command.type === 'power' && kind === 'switch' && wayIn) return 'This may open a way into your home.'
  const heatTo = command.type === 'temperature' ? command.value : command.type === 'power' && command.on ? state.target : undefined
  if (heatTo !== undefined) {
    const t = celsius(heatTo, state.unit)
    if (kind === 'boiler' && t > 60) return 'Water this hot can scald.'
    if (kind === 'thermostat' && t > 25) return 'That is unusually warm.'
  }
  return null
}

/** A few words saying what a command will do to the named device. */
export function describe(name: string, c: Command, unit = '°C'): string {
  switch (c.type) {
    case 'power': return `Turn ${name} ${c.on ? 'on' : 'off'}`
    case 'brightness': return `Set ${name} to ${c.value}%`
    case 'temperature': return `Set ${name} to ${c.value}${unit}`
    case 'position': return c.value === 0 ? `Close ${name}` : c.value === 100 ? `Open ${name}` : `Open ${name} to ${c.value}%`
    case 'lock': return `${c.locked ? 'Lock' : 'Unlock'} ${name}`
  }
}

/** The one line that sums up a device. */
export function summary(kind: Device['kind'], s: DeviceState): string {
  if (!s.online) return 'Offline'
  const unit = s.unit ?? ''
  const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))
  switch (kind) {
    case 'light': return s.on ? (s.dimmable && s.brightness !== undefined ? `On, ${s.brightness}%` : 'On') : 'Off'
    case 'thermostat':
    case 'boiler': {
      const now = s.current !== undefined ? `${n(s.current)}${unit}` : s.on === false ? 'Off' : 'On'
      return s.on === false ? (s.current !== undefined ? `${now}, off` : 'Off') : s.target !== undefined ? `${now}, set to ${n(s.target)}${unit}` : now
    }
    case 'sensor': return s.value === undefined ? 'No reading' : `${typeof s.value === 'number' ? n(s.value) : s.value}${unit && unit !== '%' && !unit.startsWith('°') ? ' ' : ''}${unit}`
    case 'contact': return s.open ? 'Open' : 'Closed'
    case 'cover': return s.position === undefined ? 'Unknown' : s.position === 0 ? 'Closed' : s.position === 100 ? 'Open' : `${s.position}% open`
    case 'lock': return s.locked ? 'Locked' : 'Unlocked'
    default: return s.on ? 'On' : 'Off'
  }
}

/** Worth a glance: a light or appliance that is on, or something open or unlocked. Heating is normally on, so it doesn't count. */
export function isActive({ kind, state }: Pick<Device, 'kind' | 'state'>): boolean {
  if (!state.online) return false
  if (state.open === true || state.locked === false) return true
  return state.on === true && kind !== 'thermostat' && kind !== 'boiler'
}

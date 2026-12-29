import type { Command, Device, DeviceKind, DeviceState } from '../shared/types.ts'

/** Starting state for a simulated device, so the app can be tried with nothing connected. */
export function freshState(kind: DeviceKind): DeviceState {
  const online = true
  switch (kind) {
    case 'light': return { online, on: false, dimmable: true, brightness: 80, info: { Power: '0 W' } }
    case 'switch': return { online, on: false, info: { Power: '0 W' } }
    case 'thermostat': return { online, on: true, current: 19.4, target: 21, min: 7, max: 28, unit: '°C', info: { Heating: true } }
    case 'boiler': return { online, on: true, current: 54, target: 55, min: 35, max: 70, unit: '°C', info: { 'Water pressure': '1.6 bar', Burner: 'Off' } }
    case 'sensor': return { online, value: 48, unit: '%', info: { Type: 'humidity', Battery: '87%' } }
    case 'contact': return { online, open: false, info: { Battery: '92%' } }
    case 'cover': return { online, position: 100, positionable: true, category: 'blind' }
    case 'lock': return { online, locked: true, info: { Battery: '74%' } }
    case 'fan': return { online, on: false }
    case 'media': return { online, on: false }
  }
}

/** Returns a new state with the command applied. The given state is left as it was. */
export function applyCommand(kind: DeviceKind, s: DeviceState, c: Command): DeviceState {
  const next: DeviceState = { ...s, info: { ...s.info } }
  switch (c.type) {
    case 'power': next.on = c.on; break
    case 'brightness': next.brightness = c.value; next.on = true; break
    case 'temperature': next.target = c.value; break
    case 'position': next.position = c.value; break
    case 'lock': next.locked = c.locked; break
  }
  return settle(kind, next)
}

/** Updates the readouts that follow from the state, such as power use or the burner. */
function settle(kind: DeviceKind, s: DeviceState): DeviceState {
  const info = { ...s.info }
  if (kind === 'light') info.Power = `${s.on ? Math.round(((s.brightness ?? 100) / 100) * 9) : 0} W`
  if (kind === 'switch') info.Power = `${s.on ? 38 : 0} W`
  if (kind === 'thermostat') info.Heating = Boolean(s.on && (s.current ?? 0) < (s.target ?? 0))
  if (kind === 'boiler') info.Burner = s.on && (s.current ?? 0) < (s.target ?? 0) - 1 ? 'On' : 'Off'
  return Object.keys(info).length ? { ...s, info } : s
}

/** One step of a very simple house: rooms and water drift to their target, or cool down when off. */
export function step(d: Pick<Device, 'kind' | 'state'>, seconds: number): DeviceState {
  const s = d.state
  if (s.current === undefined || s.target === undefined) return s
  const goal = s.on ? s.target : d.kind === 'boiler' ? 20 : 14
  const rate = (d.kind === 'boiler' ? 0.004 : 0.0009) * seconds
  const current = Math.round((s.current + (goal - s.current) * Math.min(1, rate)) * 1000) / 1000
  return settle(d.kind, { ...s, current: Math.abs(goal - current) < 0.05 ? goal : current })
}

export type Point = [number, number]

export const ROOM_TYPES = [
  'living', 'kitchen', 'dining', 'bedroom', 'bathroom', 'hall', 'office',
  'laundry', 'storage', 'garage', 'terrace', 'other',
] as const
export type RoomType = (typeof ROOM_TYPES)[number]

/** A named outline on a floor. */
export interface Room {
  id: string
  name: string
  type: RoomType
  /** Outline in metres. x goes right, y goes down the page. */
  points: Point[]
}

/** A door or window, drawn as a straight line from a to b, in metres. */
export interface Opening {
  id: string
  kind: 'door' | 'window'
  a: Point
  b: Point
}

/** One storey of the home, with its rooms, doors and windows. */
export interface Floor {
  id: string
  name: string
  rooms: Room[]
  openings: Opening[]
}

export interface Plan {
  floors: Floor[]
}

export const DEVICE_KINDS = [
  'light', 'switch', 'thermostat', 'boiler', 'sensor', 'contact', 'cover', 'lock', 'fan', 'media',
] as const
export type DeviceKind = (typeof DEVICE_KINDS)[number]

/** One shape for every device. A field is present only if the device reports it. */
export interface DeviceState {
  online: boolean
  on?: boolean
  brightness?: number
  dimmable?: boolean
  current?: number
  target?: number
  min?: number
  max?: number
  unit?: string
  value?: number | string
  open?: boolean
  position?: number
  /** False for covers that can only open and close. */
  positionable?: boolean
  locked?: boolean
  /** Anything else the device tells us, such as pressure or battery. */
  info?: Record<string, string | number | boolean>
}

export interface Device {
  id: string
  source: 'simulated' | 'home-assistant'
  externalId: string | null
  name: string
  kind: DeviceKind
  floorId: string | null
  roomId: string | null
  position: Point | null
  state: DeviceState
}

export type Command =
  | { type: 'power'; on: boolean }
  | { type: 'brightness'; value: number }
  | { type: 'temperature'; value: number }
  | { type: 'position'; value: number }
  | { type: 'lock'; locked: boolean }

export interface Discovered {
  externalId: string
  name: string
  kind: DeviceKind
  state: DeviceState
}

export interface Status {
  homeAssistant: { configured: boolean; url: string | null; connected: boolean; error: string | null }
}

/** The whole home as the server sends it. */
export interface HomeSnapshot {
  name: string
  plan: Plan
  devices: Device[]
  status: Status
}

/** Either one device's new state or a fresh copy of the home. */
export type ServerEvent =
  | { type: 'state'; id: string; state: DeviceState }
  | { type: 'home'; home: HomeSnapshot }

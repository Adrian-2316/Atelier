import { randomUUID } from 'node:crypto'
import { checkCommand } from '../shared/devices.ts'
import { DEVICE_KINDS } from '../shared/types.ts'
import type { Command, Device, DeviceKind, DeviceState, Discovered, Plan, Point, Room } from '../shared/types.ts'
import { bounds, centre, contains, roomAt, round } from '../shared/plan.ts'
import type { Db } from './db.ts'
import { HomeAssistant } from './home-assistant.ts'
import { HttpError } from './http.ts'
import { applyCommand, freshState, step } from './simulator.ts'

interface Row {
  id: string; source: Device['source']; external_id: string | null; name: string; kind: DeviceKind; floor_id: string | null
  room_id: string | null; x: number | null; y: number | null; ask_first: number; state: string
}

const SIM_SECONDS = 2
const HA_SECONDS = 4
const READING_GAP = 5 * 60_000
const KEEP_DAYS = 30

export class Devices {
  db: Db
  plan: () => Plan
  changed: (id: string, state: DeviceState) => void
  devices = new Map<string, Device>()
  ha: HomeAssistant | null = null
  haError: string | null = null
  haConnected = false
  onStatus: () => void
  timers: NodeJS.Timeout[] = []
  lastReading = new Map<string, { at: number; value: number }>()
  polling: Promise<void> | null = null

  constructor(db: Db, plan: () => Plan, changed: (id: string, state: DeviceState) => void, onStatus: () => void) {
    this.db = db
    this.plan = plan
    this.changed = changed
    this.onStatus = onStatus
    for (const r of db.prepare('select * from devices order by rowid').all() as unknown as Row[]) {
      const state = JSON.parse(r.state) as DeviceState
      this.devices.set(r.id, {
        id: r.id, source: r.source, externalId: r.external_id, name: r.name, kind: r.kind, floorId: r.floor_id, roomId: r.room_id,
        position: r.x === null || r.y === null ? null : [r.x, r.y], askFirst: r.ask_first === 1,
        state: r.source === 'home-assistant' ? { ...state, online: false } : state,
      })
    }
  }

  start() {
    this.timers.push(
      setInterval(() => this.simulate(), SIM_SECONDS * 1000).unref(),
      setInterval(() => void this.poll(), HA_SECONDS * 1000).unref(),
      setInterval(() => this.db.prepare('delete from readings where at < ?').run(Date.now() - KEEP_DAYS * 86_400_000), 3_600_000).unref(),
    )
  }
  stop() { this.timers.forEach(clearInterval) }

  list(): Device[] { return [...this.devices.values()] }
  /** Returns the device with this id, or throws a 404. */
  get(id: string): Device {
    const d = this.devices.get(id)
    if (!d) throw new HttpError(404, 'That device no longer exists.')
    return d
  }

  connect(ha: HomeAssistant | null) {
    this.ha = ha
    this.haError = null
    this.haConnected = false
    if (!ha) this.offline()
  }

  simulate() {
    for (const d of this.devices.values()) if (d.source === 'simulated') this.update(d, step(d, SIM_SECONDS))
  }

  /** Reads Home Assistant once. Calls that overlap share the same read. */
  poll(): Promise<void> {
    return this.polling ??= this.read().finally(() => { this.polling = null })
  }

  async read() {
    const ha = this.ha
    if (!ha) return
    const before = `${this.haConnected}${this.haError}`
    try {
      const reported = new Map((await ha.discover()).map(d => [d.externalId, d]))
      if (this.ha !== ha) return
      this.haConnected = true
      this.haError = null
      for (const d of this.devices.values()) {
        if (d.source !== 'home-assistant') continue
        const latest = reported.get(d.externalId!)
        this.update(d, latest && latest.kind === d.kind ? latest.state : { ...d.state, online: false })
      }
    } catch (error) {
      if (this.ha !== ha) return
      this.haConnected = false
      this.haError = (error as Error).message
      this.offline()
    }
    if (before !== `${this.haConnected}${this.haError}`) this.onStatus()
  }

  offline() {
    for (const d of this.devices.values()) if (d.source === 'home-assistant') this.update(d, { ...d.state, online: false })
  }

  update(d: Device, state: DeviceState) {
    const next = JSON.stringify(state)
    if (next === JSON.stringify(d.state)) return this.record(d) // a steady value is a reading too
    // The simulator moves by hundredths. Only tell screens about changes that they would show.
    const coarse = (s: DeviceState) => JSON.stringify(s, (_, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))
    const visible = coarse(state) !== coarse(d.state)
    d.state = state
    this.record(d)
    if (!visible) return
    this.db.prepare('update devices set state = ? where id = ?').run(next, d.id)
    this.changed(d.id, state)
  }

  record(d: Device) {
    const value = d.state.current ?? d.state.value
    if (!d.state.online || typeof value !== 'number') return
    const last = this.lastReading.get(d.id)
    const at = Date.now()
    if (last && at - last.at < READING_GAP) return
    this.lastReading.set(d.id, { at, value })
    this.db.prepare('insert or replace into readings values (?, ?, ?)').run(d.id, at, value)
  }

  /** The readings recorded for a device over the last hours, oldest first. */
  history(id: string, hours: number) {
    this.get(id)
    return this.db.prepare('select at, value from readings where device_id = ? and at > ? order by at').all(id, Date.now() - hours * 3_600_000) as unknown as { at: number; value: number }[]
  }

  /** Checks a command, then runs it on the simulator or through Home Assistant. */
  async command(id: string, input: unknown): Promise<Device> {
    const d = this.get(id)
    const command: Command = checkCommand(d, input)
    if (d.source === 'simulated') {
      this.update(d, applyCommand(d.kind, d.state, command))
      return d
    }
    if (!this.ha) throw new HttpError(409, 'Home Assistant is not connected.')
    await this.ha.command(d.externalId!, command, d.state)
    // A read that began before the command would bring back the old state.
    await this.polling
    await this.poll()
    return d
  }

  async discover(): Promise<Discovered[]> {
    if (!this.ha) throw new HttpError(409, 'Connect Home Assistant in Settings first.')
    const added = new Set(this.list().map(d => d.externalId))
    return (await this.ha.discover()).filter(d => !added.has(d.externalId))
  }

  /** Where a device goes when only its room is known: spread out, so the markers don't pile up. */
  spot(floorId: string | null, roomId: string | null): Point | null {
    const room = this.plan().floors.find(f => f.id === floorId)?.rooms.find(r => r.id === roomId)
    if (!room) return null
    const [cx, cy] = centre(room.points)
    const taken = this.list().filter(d => d.roomId === roomId).length
    if (taken === 0) return [cx, cy]
    for (let i = taken; i < taken + 24; i++) {
      const p: Point = [cx + Math.cos(i * 2.4) * 0.55 * Math.sqrt(i), cy + Math.sin(i * 2.4) * 0.55 * Math.sqrt(i)]
      if (roomAt({ id: '', name: '', rooms: [room], openings: [] }, p)) return p
    }
    return [cx, cy]
  }

  /** Works out the floor, room and position asked for in a request body. */
  place(body: Record<string, unknown>): Pick<Device, 'floorId' | 'roomId' | 'position'> {
    const floor = this.plan().floors.find(f => f.id === body.floorId)
    if (!floor) return { floorId: null, roomId: null, position: null }
    const p = body.position
    if (Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Math.abs(n) <= 500)) {
      const position = p as Point
      return { floorId: floor.id, roomId: roomAt(floor, position)?.id ?? null, position }
    }
    const room = floor.rooms.find(r => r.id === body.roomId)
    return { floorId: floor.id, roomId: room?.id ?? null, position: room ? this.spot(floor.id, room.id) : null }
  }

  async add(body: Record<string, unknown>): Promise<Device> {
    if (this.devices.size >= 500) throw new HttpError(400, 'A home can have up to 500 devices.')
    let found: Discovered
    if (body.source === 'home-assistant') {
      const match = (await this.discover()).find(d => d.externalId === body.externalId)
      if (!match) throw new HttpError(404, 'Home Assistant no longer lists that device, or it is already added.')
      found = match
    } else {
      const kind = body.kind as DeviceKind
      if (!DEVICE_KINDS.includes(kind)) throw new HttpError(400, 'Choose what kind of device it is.')
      found = { externalId: '', name: '', kind, state: freshState(kind) }
    }
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : found.name
    if (!name) throw new HttpError(400, 'Give the device a name.')
    const d: Device = {
      id: randomUUID(), source: body.source === 'home-assistant' ? 'home-assistant' : 'simulated', externalId: found.externalId || null,
      name, kind: found.kind, askFirst: body.askFirst === true, state: found.state, ...this.place(body),
    }
    this.db.prepare('insert into devices values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(d.id, d.source, d.externalId, d.name, d.kind, d.floorId, d.roomId,
      d.position?.[0] ?? null, d.position?.[1] ?? null, Number(d.askFirst), JSON.stringify(d.state))
    this.devices.set(d.id, d)
    this.record(d)
    return d
  }

  edit(id: string, body: Record<string, unknown>): Device {
    const d = this.get(id)
    if (typeof body.name === 'string' && body.name.trim()) d.name = body.name.trim().slice(0, 60)
    if (typeof body.askFirst === 'boolean') d.askFirst = body.askFirst
    if ('floorId' in body) Object.assign(d, this.place(body))
    this.save(d)
    return d
  }

  save(d: Device) {
    this.db.prepare('update devices set name = ?, floor_id = ?, room_id = ?, x = ?, y = ?, ask_first = ? where id = ?')
      .run(d.name, d.floorId, d.roomId, d.position?.[0] ?? null, d.position?.[1] ?? null, Number(d.askFirst), d.id)
  }

  remove(id: string) {
    this.get(id)
    this.db.prepare('delete from devices where id = ?').run(id)
    this.devices.delete(id)
    this.lastReading.delete(id)
  }

  /** After the plan changes, keeps each device in its room, and moves or stretches its place along with the room. */
  replace(before: Plan) {
    const floors = this.plan().floors
    const frame = (r: Room) => bounds({ id: '', name: '', rooms: [r], openings: [] })
    for (const d of this.devices.values()) {
      const old = before.floors.flatMap(f => f.rooms).find(r => r.id === d.roomId)
      const floor = floors.find(f => f.rooms.some(r => r.id === d.roomId)) ?? floors.find(f => f.id === d.floorId)
      const room = floor?.rooms.find(r => r.id === d.roomId)
      if (floor && room) {
        d.floorId = floor.id
        if (d.position && old) {
          const a = frame(old), b = frame(room)
          const moved: Point = [
            round(b.x0 + ((d.position[0] - a.x0) * (b.x1 - b.x0)) / (a.x1 - a.x0)),
            round(b.y0 + ((d.position[1] - a.y0) * (b.y1 - b.y0)) / (a.y1 - a.y0)),
          ]
          d.position = contains(room.points, moved) ? moved : centre(room.points)
        } else d.position = centre(room.points)
      } else {
        // Its room is gone. Use the room that is now in the same place, if there is one.
        const under = d.position && floor ? roomAt(floor, d.position) : undefined
        if (under) d.roomId = under.id
        else Object.assign(d, { floorId: null, roomId: null, position: null })
      }
      this.save(d)
    }
  }
}

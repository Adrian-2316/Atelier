import { useEffect, useState } from 'react'
import { area } from '../../shared/plan.ts'
import type { Device, HomeSnapshot, Room } from '../../shared/types.ts'
import { api } from './api.ts'
import { DeviceCard } from './DeviceCard.tsx'
import { AddDevice } from './Devices.tsx'
import { HomeMap } from './HomeMap.tsx'
import { Icon, Problem, useAction } from './ui.tsx'

export function MapPage({ home, room, setRoom, device, setDevice, onEdit }: {
  home: HomeSnapshot; room: string | null; setRoom: (id: string | null) => void; device: string | null; setDevice: (id: string | null) => void; onEdit: (floorId: string) => void
}) {
  const { floors } = home.plan
  const chosen = floors.find(f => f.rooms.some(r => r.id === room))
  const [floorId, setFloorId] = useState(chosen?.id ?? floors[0]!.id)
  const floor = floors.find(f => f.id === floorId) ?? floors[0]!
  const [placing, setPlacing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const { error, run } = useAction()
  const selected = floor.rooms.find(r => r.id === room) ?? null
  const moving = home.devices.find(d => d.id === placing) ?? null

  useEffect(() => { if (chosen) setFloorId(chosen.id) }, [chosen?.id])

  const pickRoom = (id: string | null) => { setRoom(id); setDevice(null) }
  const pickDevice = (id: string) => { setDevice(id); setRoom(home.devices.find(d => d.id === id)?.roomId ?? null) }
  const card = (d: Device) => (
    <DeviceCard key={d.id} device={d} home={home} open={d.id === device} onToggle={() => setDevice(d.id === device ? null : d.id)} onPlace={() => setPlacing(d.id)} />
  )
  const inside = (r: Room) => home.devices.filter(d => d.roomId === r.id)

  return (
    <main className="map-page">
      <div className="stage">
        <HomeMap key={floor.id} floor={floor} devices={home.devices} selectedRoom={selected?.id ?? null} selectedDevice={device} placing={moving}
          onRoom={pickRoom} onDevice={pickDevice}
          onPlace={position => void run(async () => { await api.editDevice(placing!, { floorId: floor.id, position }); setPlacing(null) })} />
        {floors.length > 1 && (
          <div className="floors" role="group" aria-label="Floor">
            {[...floors].reverse().map(f => <button key={f.id} type="button" aria-pressed={f.id === floor.id} onClick={() => { setFloorId(f.id); pickRoom(null) }}>{f.name}</button>)}
          </div>
        )}
        {moving && <div className="placing" role="status"><span>Tap where {moving.name} is.</span><button type="button" onClick={() => setPlacing(null)}>Cancel</button></div>}
      </div>
      <aside className="panel">
        <Problem>{error}</Problem>
        {selected ? (
          <>
            <button type="button" className="quiet back" onClick={() => pickRoom(null)}><Icon name="back" />All rooms</button>
            <header><h1>{selected.name}</h1><p>{area(selected.points).toFixed(1)} m²</p></header>
            {inside(selected).length ? <ul className="devices">{inside(selected).map(card)}</ul> : <p className="hint">Nothing here yet. Add a light, a thermostat or anything else that's in this room.</p>}
            <button type="button" onClick={() => setAdding(true)}>Add a device here</button>
          </>
        ) : (
          <>
            <header><h1>{floor.name}</h1><p>{floor.rooms.reduce((s, r) => s + area(r.points), 0).toFixed(0)} m²</p></header>
            <ul className="rooms">
              {floor.rooms.map(r => <li key={r.id}><button type="button" onClick={() => pickRoom(r.id)}><strong>{r.name}</strong><span>{digest(inside(r))}</span></button></li>)}
            </ul>
            <div className="actions"><button type="button" onClick={() => onEdit(floor.id)}>Edit the plan</button><button type="button" onClick={() => setAdding(true)}>Add a device</button></div>
          </>
        )}
      </aside>
      {adding && <AddDevice home={home} floorId={floor.id} roomId={selected?.id ?? null} onClose={() => setAdding(false)} />}
    </main>
  )
}

function digest(devices: Device[]): string {
  const parts: string[] = []
  const heat = devices.find(d => d.kind === 'thermostat' && d.state.online && d.state.current !== undefined)
  if (heat) parts.push(`${heat.state.current!.toFixed(1)}${heat.state.unit ?? '°'}`)
  const lamps = devices.filter(d => d.kind === 'light' && d.state.online && d.state.on).length
  if (lamps) parts.push(lamps === 1 ? '1 light on' : `${lamps} lights on`)
  if (devices.some(d => d.kind === 'lock' && d.state.online && d.state.locked === false)) parts.push('unlocked')
  const offline = devices.filter(d => !d.state.online).length
  if (offline) parts.push(`${offline} offline`)
  return parts.join(', ') || (devices.length ? (devices.length === 1 ? '1 device' : `${devices.length} devices`) : 'No devices')
}

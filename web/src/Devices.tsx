import { useEffect, useState } from 'react'
import { summary } from '../../shared/devices.ts'
import type { Device, DeviceKind, Discovered, HomeSnapshot } from '../../shared/types.ts'
import { api } from './api.ts'
import { DeviceCard } from './DeviceCard.tsx'
import { Icon, Modal, Problem, useAction } from './ui.tsx'

export const KIND_NAMES: Record<DeviceKind, string> = {
  light: 'Light', switch: 'Plug or switch', thermostat: 'Thermostat', boiler: 'Boiler', sensor: 'Sensor', contact: 'Door or window sensor',
  cover: 'Blind or shutter', lock: 'Lock', fan: 'Fan', media: 'Speaker or TV',
}

export function DevicesPage({ home, onShow, onSettings }: { home: HomeSnapshot; onShow: (id: string) => void; onSettings: () => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const groups = [
    ...home.plan.floors.flatMap(f => f.rooms.map(r => ({ id: r.id, name: r.name, devices: home.devices.filter(d => d.roomId === r.id) }))),
    { id: 'none', name: 'Not on the map', devices: home.devices.filter(d => !d.roomId) },
  ].filter(g => g.devices.length)
  const homeAssistant = home.status.homeAssistant
  const card = (d: Device) => <DeviceCard key={d.id} device={d} home={home} open={open === d.id} onToggle={() => setOpen(open === d.id ? null : d.id)} onShow={d.roomId ? () => onShow(d.id) : undefined} />
  return (
    <main className="page">
      <header className="page-top"><h1>Devices</h1><button type="button" className="primary" onClick={() => setAdding(true)}>Add a device</button></header>
      {homeAssistant.configured && !homeAssistant.connected && homeAssistant.error && <p className="problem">{homeAssistant.error}</p>}
      {!homeAssistant.configured && <p className="hint">To control your real devices, <button type="button" className="link" onClick={onSettings}>connect Home Assistant</button>. Until then, you can try simulated ones.</p>}
      <div className="groups">{groups.map(g => <section key={g.id}><h2>{g.name}</h2><ul className="devices">{g.devices.map(card)}</ul></section>)}</div>
      {!groups.length && <p className="empty">No devices yet.</p>}
      {adding && <AddDevice home={home} floorId={null} roomId={null} onClose={() => setAdding(false)} />}
    </main>
  )
}

export function AddDevice({ home, floorId, roomId, onClose }: { home: HomeSnapshot; floorId: string | null; roomId: string | null; onClose: () => void }) {
  const real = home.status.homeAssistant.configured
  const [source, setSource] = useState<'home-assistant' | 'simulated'>(real ? 'home-assistant' : 'simulated')
  const [place, setPlace] = useState(roomId ? `${floorId}/${roomId}` : '')
  const [found, setFound] = useState<Discovered[] | null>(null)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<DeviceKind>('light')
  const [name, setName] = useState('')
  const { busy, error, run } = useAction()
  useEffect(() => { if (source === 'home-assistant' && !found) void run(async () => setFound(await api.discover())) }, [source])

  const add = (input: Record<string, unknown>) => run(async () => {
    const [floor, room] = place.split('/')
    await api.addDevice({ ...input, floorId: floor || null, roomId: room ?? null })
    if (input.source === 'home-assistant') setFound(f => f && f.filter(d => d.externalId !== input.externalId))
    else onClose()
  })
  const words = search.toLowerCase().trim()
  const matches = (found ?? []).filter(d => !words || `${d.name} ${d.externalId} ${KIND_NAMES[d.kind]}`.toLowerCase().includes(words))
  return (
    <Modal title="Add a device" onClose={onClose}>
      <div className="choice" role="group" aria-label="Where it comes from">
        <button type="button" aria-pressed={source === 'home-assistant'} disabled={!real} onClick={() => setSource('home-assistant')}>From Home Assistant</button>
        <button type="button" aria-pressed={source === 'simulated'} onClick={() => setSource('simulated')}>Simulated</button>
      </div>
      {!real && <p className="hint">Connect Home Assistant in Settings to add your real devices. A simulated one only pretends, so you can try the app.</p>}
      <label>Room
        <select value={place} onChange={e => setPlace(e.target.value)}>
          <option value="">Not on the map</option>
          {home.plan.floors.map(f => <optgroup key={f.id} label={f.name}>{f.rooms.map(r => <option key={r.id} value={`${f.id}/${r.id}`}>{r.name}</option>)}</optgroup>)}
        </select>
      </label>
      {source === 'simulated' ? (
        <form onSubmit={e => { e.preventDefault(); void add({ source, kind, name }) }}>
          <label>Kind<select value={kind} onChange={e => setKind(e.target.value as DeviceKind)}>{Object.entries(KIND_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Name<input value={name} maxLength={60} required placeholder="Desk lamp" onChange={e => setName(e.target.value)} /></label>
          <button className="primary" disabled={busy}>Add device</button>
        </form>
      ) : (
        <>
          <label>Search<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Boiler, kitchen, light" /></label>
          {!found && busy && <p className="hint">Asking Home Assistant.</p>}
          <ul className="found">
            {matches.slice(0, 80).map(d => (
              <li key={d.externalId}><Icon name={d.kind} /><span><strong>{d.name}</strong><small>{summary(d.kind, d.state)}</small></span>
                <button type="button" disabled={busy} aria-label={`Add ${d.name}`} onClick={() => void add({ source, externalId: d.externalId })}>Add</button></li>
            ))}
          </ul>
          {matches.length > 80 && <p className="hint">Showing 80 of {matches.length}. Search to find the rest.</p>}
          {found && !matches.length && <p className="hint">{words ? 'Nothing matches that.' : 'Everything that Atelier Home can handle is already added.'}</p>}
        </>
      )}
      <Problem>{error}</Problem>
    </Modal>
  )
}

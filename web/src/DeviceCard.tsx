import { useEffect, useRef, useState } from 'react'
import { abilities, isActive, summary } from '../../shared/devices.ts'
import type { Command, Device, HomeSnapshot } from '../../shared/types.ts'
import { api } from './api.ts'
import { Icon, Problem, Switch, useAction } from './ui.tsx'

export function DeviceCard({ device, open, onToggle, home, onPlace, onShow }: {
  device: Device; open: boolean; onToggle: () => void; home: HomeSnapshot; onPlace?: () => void; onShow?: () => void
}) {
  const { busy, error, run } = useAction()
  const can = abilities(device)
  const { state } = device
  const send = (c: Command) => run(() => api.command(device.id, c))
  return (
    <li className="device" data-on={isActive(device)}>
      <div className="device-top">
        <button type="button" className="device-name" aria-expanded={open} onClick={onToggle}>
          <Icon name={device.kind} />
          <span><strong>{device.name}</strong><small data-off={!state.online}>{summary(device.kind, state)}{device.source === 'simulated' && ' (simulated)'}</small></span>
        </button>
        {can.power && <Switch on={state.on === true} label={device.name} disabled={busy || !state.online} onChange={on => send({ type: 'power', on })} />}
        {can.lock && <button type="button" disabled={busy || !state.online} onClick={() => send({ type: 'lock', locked: !state.locked })}>{state.locked ? 'Unlock' : 'Lock'}</button>}
        {can.position && state.positionable === false && <button type="button" disabled={busy || !state.online} onClick={() => send({ type: 'position', value: state.position ? 0 : 100 })}>{state.position ? 'Close' : 'Open'}</button>}
      </div>
      {can.brightness && (open || state.on) && <Slider label={`${device.name} brightness`} value={state.on ? state.brightness ?? 100 : 0} min={1} disabled={!state.online} onCommit={value => send({ type: 'brightness', value })} />}
      {can.position && state.positionable !== false && <Slider label={`${device.name} position`} value={state.position ?? 0} min={0} disabled={!state.online} onCommit={value => send({ type: 'position', value })} />}
      {can.temperature && (state.on !== false || open) && <Temperature device={device} onCommit={value => send({ type: 'temperature', value })} />}
      <Problem>{error}</Problem>
      {open && <Details device={device} home={home} onPlace={onPlace} onShow={onShow} />}
    </li>
  )
}

/** A percentage slider that sends its value when the user lets go, not while dragging. */
function Slider({ label, value, min, disabled, onCommit }: { label: string; value: number; min: number; disabled: boolean; onCommit: (v: number) => Promise<void> }) {
  const [draft, setDraft] = useState<number | null>(null)
  const sent = useRef<number | null>(null)
  const commit = () => {
    if (draft === null || draft === sent.current) return
    sent.current = draft
    // Then show what the device reports, whether or not it did as it was told.
    void onCommit(draft).then(() => { sent.current = null; setDraft(d => (d === draft ? null : d)) })
  }
  return (
    <div className="slider">
      <input type="range" aria-label={label} min={min} max={100} value={draft ?? value} disabled={disabled}
        onChange={e => setDraft(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <output>{draft ?? value}%</output>
    </div>
  )
}

/** Steps the target temperature, and waits briefly after the last tap before sending it. */
function Temperature({ device, onCommit }: { device: Device; onCommit: (v: number) => Promise<void> }) {
  const { target = 20, min = 5, max = 30, unit = '°C', online } = device.state
  const [draft, setDraft] = useState<number | null>(null)
  const pending = useRef<{ timer: number; send: () => void } | null>(null)
  useEffect(() => () => pending.current?.send(), []) // leaving the page doesn't cancel a change
  const step = device.kind === 'boiler' || unit === '°F' ? 1 : 0.5
  const change = (by: number) => {
    const next = Math.min(max, Math.max(min, (draft ?? target) + by))
    setDraft(next)
    if (pending.current) clearTimeout(pending.current.timer)
    const send = () => {
      clearTimeout(pending.current?.timer)
      pending.current = null
      void onCommit(next).then(() => setDraft(d => (d === next ? null : d)))
    }
    pending.current = { timer: window.setTimeout(send, 700), send }
  }
  const shown = draft ?? target
  return (
    <div className="temperature" role="group" aria-label={`${device.name} target`}>
      <button type="button" aria-label="Cooler" disabled={!online || shown <= min} onClick={() => change(-step)}><Icon name="minus" /></button>
      <output aria-live="polite">{shown}<small>{unit}</small></output>
      <button type="button" aria-label="Warmer" disabled={!online || shown >= max} onClick={() => change(step)}><Icon name="plus" /></button>
    </div>
  )
}

function Details({ device, home, onPlace, onShow }: { device: Device; home: HomeSnapshot; onPlace?: () => void; onShow?: () => void }) {
  const { busy, error, run } = useAction()
  const [name, setName] = useState(device.name)
  const [sure, setSure] = useState(false)
  const info = Object.entries(device.state.info ?? {})
  const measures = typeof (device.state.current ?? device.state.value) === 'number'
  return (
    <div className="details">
      {measures && <History device={device} />}
      {info.length > 0 && <dl>{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v === true ? 'Yes' : v === false ? 'No' : v}</dd></div>)}</dl>}
      <form onSubmit={e => { e.preventDefault(); void run(() => api.editDevice(device.id, { name })) }}>
        <label>Name<input value={name} maxLength={60} onChange={e => setName(e.target.value)} /></label>
        {name.trim() && name !== device.name && <button disabled={busy}>Save name</button>}
      </form>
      <label>Room
        <select value={device.roomId ? `${device.floorId}/${device.roomId}` : ''} disabled={busy}
          onChange={e => { const [floorId, roomId] = e.target.value.split('/'); void run(() => api.editDevice(device.id, { floorId: floorId || null, roomId: roomId ?? null })) }}>
          <option value="">Not on the map</option>
          {home.plan.floors.map(f => <optgroup key={f.id} label={f.name}>{f.rooms.map(r => <option key={r.id} value={`${f.id}/${r.id}`}>{r.name}</option>)}</optgroup>)}
        </select>
      </label>
      <div className="line">
        <span>The assistant asks before changing this</span>
        <Switch on={device.askFirst} label="The assistant asks before changing this" disabled={busy} onChange={askFirst => void run(() => api.editDevice(device.id, { askFirst }))} />
      </div>
      <div className="actions">
        {onPlace && <button type="button" onClick={onPlace}>Move on the map</button>}
        {onShow && <button type="button" onClick={onShow}>Show on the map</button>}
        {sure
          ? <button type="button" className="danger" disabled={busy} onClick={() => void run(() => api.removeDevice(device.id))}>Yes, remove it from Atelier Home</button>
          : <button type="button" className="quiet" onClick={() => setSure(true)}>Remove</button>}
      </div>
      <Problem>{error}</Problem>
    </div>
  )
}

function History({ device }: { device: Device }) {
  const [rows, setRows] = useState<{ at: number; value: number }[] | null>(null)
  useEffect(() => { let on = true; api.history(device.id).then(r => { if (on) setRows(r) }, () => {}); return () => { on = false } }, [device.id])
  if (!rows) return null
  if (rows.length < 3) return <p className="hint">Its last 24 hours will show here once there are a few readings.</p>
  const values = rows.map(r => r.value), low = Math.min(...values), high = Math.max(...values)
  const start = rows[0]!.at, span = rows.at(-1)!.at - start || 1, range = high - low || 1
  const line = rows.map(r => `${(((r.at - start) / span) * 100).toFixed(2)},${(28 - ((r.value - low) / range) * 26).toFixed(2)}`).join(' ')
  const unit = device.state.unit ?? ''
  const format = (v: number) => (Number.isInteger(v) ? v : v.toFixed(1))
  return (
    <figure>
      <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points={line} /></svg>
      <figcaption>Last 24 hours: between {format(low)}{unit} and {format(high)}{unit}</figcaption>
    </figure>
  )
}

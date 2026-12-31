import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as PointerDown, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { SAMPLE_PLAN } from '../server/sample.ts'
import { area, centre, roomAt, round, wallsOf } from '../shared/plan.ts'
import type { Point, Room, RoomType } from '../shared/types.ts'
import { Icon } from '../web/src/ui.tsx'
import '../web/src/styles.css'
import { ends, floorOf, hang, nearestSide, rescale, setLength, sideOf } from './geometry.ts'
import type { Draft } from './geometry.ts'
import { House3D } from './house3d.tsx'
import './prototype.css'

const STEPS = ['Picture', 'Scale', 'Rooms', 'Radiators', 'Use it'] as const
type Step = (typeof STEPS)[number]
type Picture = { url: string | null; w: number; h: number }

// The sample picture is the app's invented flat, drawn at 60 pixels to the metre.
const PIXELS = 60, LEFT = 90, TOP = 120
const SAMPLE: Picture = { url: null, w: 840, h: 800 }
const sample = SAMPLE_PLAN.floors[0]!
const moved = ([x, y]: Point): Point => [round(x + LEFT / PIXELS), round(y + TOP / PIXELS)]
const ROOMS = sample.rooms.map(r => ({ ...r, points: r.points.map(moved) }))
const OPENINGS = sample.openings.map(o => ({ ...o, a: moved(o.a), b: moved(o.b) }))

const EMPTY: Draft = { scale: 10 / SAMPLE.w, rooms: [], openings: [], radiators: [] }
const traced = (ids: string[], openings: string[]): Draft => ({ scale: 1 / PIXELS, rooms: ROOMS.filter(r => ids.includes(r.id)), openings: OPENINGS.filter(o => openings.includes(o.id)), radiators: [] })
const HALF = traced(['living', 'kitchen', 'bedroom', 'bathroom'], ['d5', 'w1', 'w2', 'w3', 'w4'])
const DONE: Draft = {
  ...traced(ROOMS.map(r => r.id), OPENINGS.map(o => o.id)),
  radiators: [
    { id: 'h1', roomId: 'living', side: 0, at: 0.5, width: 1.6 }, { id: 'h2', roomId: 'living', side: 3, at: 0.5, width: 1 },
    { id: 'h3', roomId: 'kitchen', side: 0, at: 0.5, width: 1 }, { id: 'h4', roomId: 'bedroom', side: 3, at: 0.5, width: 1.2 },
    { id: 'h5', roomId: 'bathroom', side: 1, at: 0.6, width: 0.6 }, { id: 'h6', roomId: 'office', side: 2, at: 0.5, width: 1.4 },
  ],
}

let count = 0
const newId = (p: string) => `${p}${Date.now().toString(36)}${count++}`
const metres = (n: number) => `${n.toFixed(2)} m`
const KINDS: [RoomType, string][] = [['living', 'Living room'], ['kitchen', 'Kitchen'], ['bedroom', 'Bedroom'], ['bathroom', 'Bathroom'], ['hall', 'Hall'], ['office', 'Office'], ['laundry', 'Laundry'], ['terrace', 'Terrace'], ['other', 'Other']]

type Tool = 'room' | 'door' | 'window' | 'radiator' | null
type Climate = Record<string, { now: number; target: number }>
const START_NOW = [19.4, 20.1, 18.2, 21.3, 18.6, 17.9, 19, 12]

function Prototype() {
  const [draft, setDraft] = useState(HALF)
  const [undo, setUndo] = useState<Draft[]>([])
  const [picture, setPicture] = useState(SAMPLE)
  const [step, setStep] = useState<Step>('Rooms')
  const [tool, setTool] = useState<Tool>(null)
  const [room, setRoom] = useState<string | null>('living')
  const [radiator, setRadiator] = useState<string | null>(null)
  const [ruler, setRuler] = useState<[Point, Point]>([[LEFT, TOP], [LEFT + 5.4 * PIXELS, TOP]])
  const [faint, setFaint] = useState(60)
  const [note, setNote] = useState<string | null>(null)
  const [climate, setClimate] = useState<Climate>({})

  const change = (next: Draft) => { setUndo(u => [...u.slice(-49), draft]); setDraft(next); setNote(null) }
  const go = (s: Step) => { setStep(s); setTool(null); setNote(null); setRadiator(null) }
  const jump = (d: Draft, s: Step, r: string | null) => { setDraft(d); setUndo([]); setPicture(SAMPLE); setRuler([[LEFT, TOP], [LEFT + 5.4 * PIXELS, TOP]]); setRoom(r); go(s) }
  const of = (id: string) => climate[id] ?? { now: START_NOW[draft.rooms.findIndex(r => r.id === id) % START_NOW.length]!, target: 20 }
  const heated = new Set(draft.radiators.map(r => r.roomId))
  const hot = new Set(step === 'Use it' ? [...heated].filter(id => of(id).now < of(id).target - 0.05) : [])

  // Rooms warm up towards their target, much faster than real ones.
  const tick = useRef(() => {})
  tick.current = () => {
    if (step !== 'Use it') return
    setClimate(Object.fromEntries(draft.rooms.map(r => {
      const c = of(r.id), by = heated.has(r.id) ? Math.max(-0.05, Math.min(0.1, c.target - c.now)) : 0
      return [r.id, { ...c, now: Math.round((c.now + by) * 100) / 100 }]
    })))
  }
  useEffect(() => { const t = setInterval(() => tick.current(), 1000); return () => clearInterval(t) }, [])

  const chosen = draft.rooms.find(r => r.id === room)
  const using = step === 'Use it'
  const label = (id: string): ReactNode => {
    const r = draft.rooms.find(x => x.id === id)!
    return <>{r.name}{using && heated.has(id) && <b>{of(id).now.toFixed(1)}°</b>}</>
  }

  return (
    <div className="proto">
      <section className="director" aria-label="Prototype controls">
        <p><strong>Design prototype.</strong> An invented flat. Nothing is saved or connected.</p>
        <div className="events">
          <button type="button" onClick={() => jump(EMPTY, 'Picture', null)}>Start from zero</button>
          <button type="button" onClick={() => jump(HALF, 'Rooms', 'living')}>Half drawn</button>
          <button type="button" onClick={() => jump(DONE, 'Use it', 'living')}>Finished</button>
        </div>
      </section>
      <div className="app">
        <header className="bar">
          <strong className="home-name">Your home</strong>
          <ol className="steps">{STEPS.map(s => <li key={s}><button type="button" aria-current={s === step ? 'step' : undefined} onClick={() => go(s)}>{s}</button></li>)}</ol>
          <button type="button" disabled={!undo.length} onClick={() => { setDraft(undo.at(-1)!); setUndo(undo.slice(0, -1)); setNote(null) }}>Undo</button>
        </header>
        <main className="work" data-using={using}>
          {!using && <Plan {...{ draft, change, picture, step, tool, setTool, room, setRoom, radiator, setRadiator, ruler, setRuler, faint, setNote }} />}
          <div className="stage">
            {draft.rooms.length ? <House3D draft={draft} room={room} picked={radiator} hot={hot} label={label} onRoom={id => { setRoom(id); setRadiator(null) }} />
              : <p className="nothing">Your home rises here as you draw it.</p>}
          </div>
          <aside className="panel">
            {note && <p className="problem" role="alert">{note}</p>}
            {step === 'Picture' && <PictureStep picture={picture} onSample={() => { change({ ...EMPTY }); setPicture(SAMPLE); go('Scale') }}
              onOwn={p => { change({ ...EMPTY, scale: 10 / p.w }); setPicture(p); setRuler([[p.w * 0.2, p.h * 0.3], [p.w * 0.6, p.h * 0.3]]); go('Scale') }} />}
            {step === 'Scale' && <ScaleStep draft={draft} ruler={ruler} onSet={m => { change(rescale(draft, Math.hypot(ruler[1][0] - ruler[0][0], ruler[1][1] - ruler[0][1]), m)); go('Rooms') }} />}
            {step === 'Rooms' && <RoomsStep {...{ draft, change, tool, setTool, chosen, setRoom, faint, setFaint, setNote }} />}
            {step === 'Radiators' && <RadiatorStep {...{ draft, change, tool, setTool, radiator, setRadiator }} />}
            {using && <UseStep draft={draft} chosen={chosen} setRoom={setRoom} of={of} hot={hot} onTarget={(id, target) => setClimate({ ...climate, [id]: { ...of(id), target } })} onAdd={() => go('Radiators')} />}
          </aside>
        </main>
      </div>
    </div>
  )
}

/** The flat plan, over the picture. */
function Plan({ draft, change, picture, step, tool, setTool, room, setRoom, radiator, setRadiator, ruler, setRuler, faint, setNote }: {
  draft: Draft; change: (d: Draft) => void; picture: Picture; step: Step; tool: Tool; setTool: (t: Tool) => void; room: string | null; setRoom: (id: string | null) => void
  radiator: string | null; setRadiator: (id: string | null) => void; ruler: [Point, Point]; setRuler: (r: [Point, Point]) => void; faint: number; setNote: (s: string | null) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [sketch, setSketch] = useState<[Point, Point] | null>(null)
  const [held, setHeld] = useState<{ kind: 'ruler'; end: 0 | 1 } | { kind: 'radiator'; id: string } | null>(null)
  const [preview, setPreview] = useState<Draft | null>(null)
  const shown = preview ?? draft
  const floor = floorOf(shown), w = picture.w * draft.scale, h = picture.h * draft.scale, unit = Math.max(w, h)
  const at = (e: PointerDown): Point => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return [p.x, p.y] }
  /** Lines up with corners that are close, so that rooms share walls. */
  const pull = (p: Point): Point => ([0, 1] as const).map(i => {
    const near = draft.rooms.flatMap(r => r.points.map(q => q[i])).sort((a, b) => Math.abs(a - p[i]) - Math.abs(b - p[i]))[0]
    return near !== undefined && Math.abs(near - p[i]) < unit * 0.018 ? near : round(p[i], 0.05)
  }) as Point

  const down = (e: PointerDown) => {
    const p = at(e)
    if (tool === 'room') { svg.current!.setPointerCapture(e.pointerId); return setSketch([pull(p), pull(p)]) }
    const inside = roomAt(floor, p) ?? draft.rooms.map(r => ({ r, off: nearestSide(r, p).off })).filter(x => x.off < 0.4).sort((a, b) => a.off - b.off)[0]?.r
    if (tool === 'radiator') {
      if (!inside) return setNote('Tap a wall, on the side of the room that the radiator heats.')
      const made = hang(draft, { id: newId('h'), width: 1 }, inside, p)
      if (typeof made === 'string') return setNote(made)
      change({ ...draft, radiators: [...draft.radiators, made] })
      setRadiator(made.id); setRoom(made.roomId); setTool(null)
    } else if (tool) {
      if (!inside) return setNote('Tap a wall.')
      const near = nearestSide(inside, p), s = sideOf(inside, near.side), size = Math.min(tool === 'door' ? 0.8 : 1.4, near.length - 0.2)
      if (near.off > 0.6 || size < 0.3) return setNote('Tap closer to a wall that is long enough.')
      const from = Math.min(near.length - size - 0.05, Math.max(0.05, near.t - size / 2))
      const spot = (t: number): Point => [round(s.a[0] + s.dir[0] * t), round(s.a[1] + s.dir[1] * t)]
      change({ ...draft, openings: [...draft.openings, { id: newId('o'), kind: tool, a: spot(from), b: spot(from + size) }] })
      setTool(null)
    } else if (step === 'Rooms' || step === 'Radiators') { setRoom(roomAt(floor, p)?.id ?? null); setRadiator(null) }
  }
  const move = (e: PointerDown) => {
    const p = at(e)
    if (sketch) return setSketch([sketch[0], pull(p)])
    if (held?.kind === 'ruler') {
      const q: Point = [Math.min(picture.w, Math.max(0, p[0] / draft.scale)), Math.min(picture.h, Math.max(0, p[1] / draft.scale))]
      return setRuler(held.end === 0 ? [q, ruler[1]] : [ruler[0], q])
    }
    if (held?.kind === 'radiator') {
      const r = draft.radiators.find(x => x.id === held.id)!, target = roomAt(floor, p)
      const made = target && hang(draft, r, target, p)
      if (made && typeof made !== 'string') setPreview({ ...draft, radiators: draft.radiators.map(x => (x.id === r.id ? { ...made, width: r.width } : x)) })
    }
  }
  const up = () => {
    if (sketch) {
      const [[ax, ay], [bx, by]] = sketch
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by)
      setSketch(null)
      if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return setNote('Drag from one corner of the room to the opposite one.')
      const id = newId('r')
      change({ ...draft, rooms: [...draft.rooms, { id, name: `Room ${draft.rooms.length + 1}`, type: 'other', points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }] })
      setRoom(id); setTool(null)
    }
    if (preview) { change(preview); setPreview(null) }
    setHeld(null)
  }
  const hold = (e: PointerDown, what: NonNullable<typeof held>) => { e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId); setHeld(what) }
  const chosen = shown.rooms.find(r => r.id === room)

  return (
    <div className="paper">
      <svg ref={svg} viewBox={`0 0 ${w} ${h}`} data-tool={tool} role="group" aria-label="Your floor plan" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { setSketch(null); setPreview(null); setHeld(null) }}>
        <g transform={`scale(${draft.scale})`} opacity={step === 'Picture' || step === 'Scale' ? 1 : faint / 100}>
          {picture.url ? <image href={picture.url} width={picture.w} height={picture.h} /> : <SamplePicture />}
        </g>
        {step !== 'Picture' && step !== 'Scale' && (
          <>
            {shown.rooms.map(r => <polygon key={r.id} className="traced" data-selected={r.id === room} points={r.points.map(p => p.join()).join(' ')} />)}
            {wallsOf(floor).map((x, i) => <line key={i} className={`edge ${x.kind}`} x1={x.a[0]} y1={x.a[1]} x2={x.b[0]} y2={x.b[1]} />)}
            {shown.rooms.map(r => { const [x, y] = centre(r.points); return <text key={r.id} className="name" x={x} y={y} fontSize={unit * 0.024}>{r.name}</text> })}
            {step === 'Rooms' && !tool && chosen?.points.map((_, i) => { const s = sideOf(chosen, i), k = unit * 0.032; return <g key={i} className="side"><circle cx={s.mid[0] + s.into[0] * k} cy={s.mid[1] + s.into[1] * k} r={unit * 0.018} /><text x={s.mid[0] + s.into[0] * k} y={s.mid[1] + s.into[1] * k} fontSize={unit * 0.022} dy="0.36em">{'ABCDEFGH'[i]}</text></g> })}
            {shown.radiators.map(r => {
              const owner = shown.rooms.find(x => x.id === r.roomId)
              if (!owner) return null
              const [a, b] = ends(owner, r), { into } = sideOf(owner, r.side), o = 0.17
              const line = { x1: a[0] + into[0] * o, y1: a[1] + into[1] * o, x2: b[0] + into[0] * o, y2: b[1] + into[1] * o }
              return <g key={r.id} className="radiator" data-selected={r.id === radiator} onPointerDown={e => { if (step !== 'Radiators' || tool) return; setRadiator(r.id); setRoom(r.roomId); hold(e, { kind: 'radiator', id: r.id }) }}><line className="hit" {...line} /><line className="body" {...line} /></g>
            })}
          </>
        )}
        {sketch && <><rect className="sketch" x={Math.min(sketch[0][0], sketch[1][0])} y={Math.min(sketch[0][1], sketch[1][1])} width={Math.abs(sketch[1][0] - sketch[0][0])} height={Math.abs(sketch[1][1] - sketch[0][1])} />
          <text className="name" x={(sketch[0][0] + sketch[1][0]) / 2} y={(sketch[0][1] + sketch[1][1]) / 2} fontSize={unit * 0.026}>{metres(Math.abs(sketch[1][0] - sketch[0][0]))} × {metres(Math.abs(sketch[1][1] - sketch[0][1]))}</text></>}
        {step === 'Scale' && (
          <g className="ruler" transform={`scale(${draft.scale})`}>
            <line x1={ruler[0][0]} y1={ruler[0][1]} x2={ruler[1][0]} y2={ruler[1][1]} strokeWidth={picture.w * 0.009} />
            {ruler.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={picture.w * 0.018} strokeWidth={picture.w * 0.005} onPointerDown={e => hold(e, { kind: 'ruler', end: i as 0 | 1 })} />)}
          </g>
        )}
      </svg>
    </div>
  )
}

/** A made-up plan, drawn as if someone had sent a scan of it. */
function SamplePicture() {
  const px = ([x, y]: Point): Point => [x * PIXELS + LEFT, y * PIXELS + TOP]
  return (
    <g className="scan">
      <rect width={SAMPLE.w} height={SAMPLE.h} />
      {wallsOf(sample).map((w, i) => { const a = px(w.a), b = px(w.b); return <line key={i} className={w.kind} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} /> })}
      {sample.rooms.map(r => { const [x, y] = px(centre(r.points)); return <text key={r.id} x={x} y={y}>{r.name.toUpperCase()}</text> })}
      <path d={`M${LEFT} 84v16M${LEFT + 5.4 * PIXELS} 84v16M${LEFT} 92h${5.4 * PIXELS}`} />
      <text x={LEFT + 2.7 * PIXELS} y={80}>5.40 m</text>
      <text x={SAMPLE.w - 180} y={SAMPLE.h - 40}>FLAT PLAN (INVENTED)</text>
    </g>
  )
}

function PictureStep({ picture, onSample, onOwn }: { picture: Picture; onSample: () => void; onOwn: (p: Picture) => void }) {
  const choose = (file: File | undefined) => {
    if (!file) return
    const url = URL.createObjectURL(file), img = new Image()
    img.onload = () => onOwn({ url, w: img.naturalWidth, h: img.naturalHeight })
    img.src = url
  }
  return (
    <section>
      <h1>Start with a picture</h1>
      <p>Use the plan from the estate agent, a scan, or a photo of a sketch. You draw over it, so it doesn't need to be neat.</p>
      <button type="button" className="primary" onClick={onSample}>{picture.url ? 'Go back to the sample picture' : 'Use the sample picture'}</button>
      <label className="own">Or choose your own<input id="own-picture" type="file" accept="image/*" onChange={e => choose(e.target.files?.[0])} /></label>
      <p className="hint">It stays in this browser tab.</p>
    </section>
  )
}

function ScaleStep({ draft, ruler, onSet }: { draft: Draft; ruler: [Point, Point]; onSet: (metres: number) => void }) {
  const [text, setText] = useState('5.40')
  const now = Math.hypot(ruler[1][0] - ruler[0][0], ruler[1][1] - ruler[0][1]) * draft.scale, typed = Number(text.replace(',', '.'))
  return (
    <section>
      <h1>Set the scale</h1>
      <p>Drag the two ends of the yellow line onto a wall that you know the length of. Then type that length.</p>
      <form onSubmit={e => { e.preventDefault(); if (typed > 0.2 && typed < 100 && now > 0) onSet(typed) }}>
        <label>Real length (m)<input id="real-length" inputMode="decimal" value={text} onChange={e => setText(e.target.value)} /></label>
        <button className="primary" disabled={!(typed > 0.2 && typed < 100)}>Set the scale</button>
      </form>
      <p className="hint">At the current scale, the line measures {metres(now)}. One known wall is enough for the whole plan. A longer one gives a better result.</p>
    </section>
  )
}

function RoomsStep({ draft, change, tool, setTool, chosen, setRoom, faint, setFaint, setNote }: {
  draft: Draft; change: (d: Draft) => void; tool: Tool; setTool: (t: Tool) => void; chosen: Room | undefined; setRoom: (id: string | null) => void
  faint: number; setFaint: (n: number) => void; setNote: (s: string | null) => void
}) {
  const edit = (patch: Partial<Room>) => change({ ...draft, rooms: draft.rooms.map(r => (r.id === chosen!.id ? { ...r, ...patch } : r)) })
  const next = <div className="actions"><button type="button" className={chosen ? '' : 'primary'} onClick={() => { setRoom(null); setTool('room') }}>Draw a room</button><button type="button" disabled={!draft.rooms.length} onClick={() => setTool('door')}>Door</button><button type="button" disabled={!draft.rooms.length} onClick={() => setTool('window')}>Window</button></div>
  if (tool) return <section><h1>{tool === 'room' ? 'Draw a room' : `Add a ${tool}`}</h1><p>{tool === 'room' ? 'Drag from one corner to the opposite one. It lines up with the rooms next to it.' : `Tap the wall where the ${tool} goes.`}</p><button type="button" onClick={() => setTool(null)}>Cancel</button></section>
  if (!chosen) return (
    <section>
      <h1>Rooms</h1>
      <p>{draft.rooms.length ? 'Tap a room to set its exact measurements.' : 'Draw over the picture, one room at a time.'}</p>
      {next}
      <Picture faint={faint} setFaint={setFaint} />
    </section>
  )
  const length = (side: number, value: number) => { const made = setLength(draft, chosen.id, side, value); if (typeof made === 'string') setNote(made); else change(made) }
  return (
    <section>
      <header className="room-top"><h1>{chosen.name}</h1><p>{area(chosen.points).toFixed(1)} m²</p></header>
      <label>Room<select id="room-kind" value={chosen.type} onChange={e => edit({ type: e.target.value as RoomType, name: KINDS.find(k => k[0] === e.target.value)![1] })}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <fieldset><legend>Exact wall lengths (m)</legend>
        <div className="lengths">{chosen.points.map((_, i) => <Length key={`${chosen.id}${i}${sideOf(chosen, i).length}`} name={'ABCDEFGH'[i]!} value={round(sideOf(chosen, i).length)} onChange={v => length(i, v)} />)}</div>
      </fieldset>
      <p className="hint">A wall that two rooms share moves for both.</p>
      {next}
      <div className="actions"><button type="button" className="quiet danger" onClick={() => { change({ ...draft, rooms: draft.rooms.filter(r => r.id !== chosen.id), radiators: draft.radiators.filter(r => r.roomId !== chosen.id) }); setRoom(null) }}>Delete room</button></div>
      <Picture faint={faint} setFaint={setFaint} />
    </section>
  )
}

const Picture = ({ faint, setFaint }: { faint: number; setFaint: (n: number) => void }) => <label>Picture underneath<input id="faint" type="range" min={0} max={100} value={faint} onChange={e => setFaint(Number(e.target.value))} /></label>

/** A length that applies on Enter or when you leave the field. Takes a comma or a point. */
function Length({ name, value, onChange }: { name: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(value.toFixed(2))
  const done = () => { const n = Number(text.replace(',', '.')); if (n >= 0.5 && n <= 100) { if (n !== value) onChange(n) } else setText(value.toFixed(2)) }
  return <label><span>{name}</span><input inputMode="decimal" aria-label={`Wall ${name}, metres`} value={text} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done() }} /></label>
}

function RadiatorStep({ draft, change, tool, setTool, radiator, setRadiator }: { draft: Draft; change: (d: Draft) => void; tool: Tool; setTool: (t: Tool) => void; radiator: string | null; setRadiator: (id: string | null) => void }) {
  const r = draft.radiators.find(x => x.id === radiator), owner = draft.rooms.find(x => x.id === r?.roomId)
  if (tool) return <section><h1>Add a radiator</h1><p>Tap a wall, on the side of the room that the radiator heats.</p><button type="button" onClick={() => setTool(null)}>Cancel</button></section>
  if (r && owner) return (
    <section>
      <h1>Radiator</h1>
      <p>In {owner.name.toLowerCase()}. Drag it on the plan to move it along the walls, or into another room.</p>
      <Length key={r.id + r.width} name="Width (m)" value={r.width} onChange={width => change({ ...draft, radiators: draft.radiators.map(x => (x.id === r.id ? { ...x, width: Math.min(width, 3) } : x)) })} />
      <div className="actions"><button type="button" onClick={() => setTool('radiator')}>Add another</button><button type="button" className="danger" onClick={() => { change({ ...draft, radiators: draft.radiators.filter(x => x.id !== r.id) }); setRadiator(null) }}>Delete</button></div>
    </section>
  )
  return (
    <section>
      <h1>Radiators</h1>
      <p>Each one hangs on a wall and stays on it. If you change the wall's length later, the radiator goes along.</p>
      <button type="button" className="primary" disabled={!draft.rooms.length} onClick={() => setTool('radiator')}>Add a radiator</button>
      <ul className="tally">{draft.rooms.map(x => { const n = draft.radiators.filter(y => y.roomId === x.id).length; return <li key={x.id}><span>{x.name}</span><span>{n || 'None'}</span></li> })}</ul>
    </section>
  )
}

function UseStep({ draft, chosen, setRoom, of, hot, onTarget, onAdd }: { draft: Draft; chosen: Room | undefined; setRoom: (id: string | null) => void; of: (id: string) => { now: number; target: number }; hot: Set<string>; onTarget: (id: string, t: number) => void; onAdd: () => void }) {
  const count = (id: string) => draft.radiators.filter(r => r.roomId === id).length
  if (!chosen) return (
    <section>
      <h1>Heating</h1>
      <ul className="rooms">{draft.rooms.map(r => <li key={r.id}><button type="button" onClick={() => setRoom(r.id)}><strong>{r.name}</strong><span>{count(r.id) ? `${of(r.id).now.toFixed(1)}°, ${hot.has(r.id) ? 'heating' : 'warm enough'}` : 'No radiator'}</span></button></li>)}</ul>
    </section>
  )
  const n = count(chosen.id), c = of(chosen.id)
  return (
    <section>
      <button type="button" className="quiet back" onClick={() => setRoom(null)}><Icon name="back" />All rooms</button>
      <h1>{chosen.name}</h1>
      {n ? (
        <>
          <p className="now"><b>{c.now.toFixed(1)}</b>°C <span data-hot={hot.has(chosen.id)}>{hot.has(chosen.id) ? 'Heating' : 'Warm enough'}</span></p>
          <div className="temperature" role="group" aria-label="Target temperature">
            <button type="button" aria-label="Cooler" disabled={c.target <= 7} onClick={() => onTarget(chosen.id, c.target - 0.5)}><Icon name="minus" /></button>
            <output aria-live="polite">{c.target}<small>°C</small></output>
            <button type="button" aria-label="Warmer" disabled={c.target >= 28} onClick={() => onTarget(chosen.id, c.target + 0.5)}><Icon name="plus" /></button>
          </div>
          <p className="hint">{n === 1 ? 'One radiator follows' : `${n} radiators follow`} this target together. They turn red in 3D while they heat. Time runs fast in this prototype.</p>
        </>
      ) : <><p>There's no radiator in this room.</p><button type="button" onClick={onAdd}>Add a radiator</button></>}
    </section>
  )
}

createRoot(document.getElementById('root')!).render(<Prototype />)

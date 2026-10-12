import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Approval, HomeSnapshot, Plan, ServerEvent } from '../../shared/types.ts'
import { api, ApiError } from './api.ts'
import { Assistant } from './Assistant.tsx'
import { DevicesPage } from './Devices.tsx'
import { MapPage } from './MapPage.tsx'
import { PlanEditor } from './PlanEditor.tsx'
import { SettingsPage } from './Settings.tsx'
import { Welcome } from './Welcome.tsx'
import { Icon, Problem, useAction } from './ui.tsx'

const TABS = [['map', 'Map'], ['devices', 'Devices'], ['chat', 'Assistant'], ['settings', 'Settings']] as const
type Tab = (typeof TABS)[number][0]

export function App() {
  const [session, setSession] = useState<{ setupNeeded: boolean; user: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const check = useCallback(() => api.session().then(s => { setSession(s); setError(null) }, e => setError(e.message)), [])
  useEffect(() => { void check() }, [check])
  if (error) return <main className="gate"><h1>Atelier Home</h1><Problem>{error}</Problem><button type="button" onClick={() => void check()}>Try again</button></main>
  if (!session) return null
  if (!session.user) return <Gate setup={session.setupNeeded} onDone={check} />
  return <Home user={session.user} onSignedOut={check} />
}

/** Signs in, or creates the account the first time the server is used. */
function Gate({ setup, onDone }: { setup: boolean; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? '')
    void run(async () => { await (setup ? api.setup(v('code'), v('name'), v('password')) : api.login(v('name'), v('password'))); await onDone() })
  }
  return (
    <main className="gate">
      <h1>Atelier Home</h1>
      <p>{setup ? 'Create the account that runs this home. The setup code is in the console where you started the server.' : 'Sign in to your home.'}</p>
      <form onSubmit={submit}>
        {setup && <label>Setup code<input name="code" inputMode="numeric" autoComplete="off" required autoFocus /></label>}
        <label>Your name<input name="name" autoComplete="username" maxLength={40} required /></label>
        <label>Password<input name="password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} minLength={setup ? 10 : undefined} required /></label>
        {setup && <p className="hint">At least 10 characters.</p>}
        <Problem>{error}</Problem>
        <button className="primary" disabled={busy}>{setup ? 'Create account' : 'Sign in'}</button>
      </form>
    </main>
  )
}

/** The signed-in app. Keeps the home up to date from server events and shows the chosen tab. */
function Home({ user, onSignedOut }: { user: string; onSignedOut: () => Promise<void> }) {
  const [home, setHome] = useState<HomeSnapshot | null>(null)
  const [offline, setOffline] = useState(false)
  const [tab, setTab] = useState<Tab>('map')
  const [editing, setEditing] = useState<{ plan: Plan; notice?: string; floorId?: string } | null>(null)
  const [room, setRoom] = useState<string | null>(null)
  const [device, setDevice] = useState<string | null>(null)
  const signedOut = useRef(onSignedOut)

  useEffect(() => {
    let source: EventSource, retry = 0, stopped = false
    const load = async () => {
      try { setHome(await api.home()); setOffline(false) } catch (e) {
        if ((e as ApiError).status === 401) return void signedOut.current()
        setOffline(true)
      }
    }
    const open = () => {
      source = new EventSource('/api/events')
      source.onopen = () => void load() // after a gap, start again from what is true now
      source.onmessage = m => {
        const e = JSON.parse(m.data) as ServerEvent
        if (e.type === 'home') setHome(e.home)
        else setHome(h => h && { ...h, devices: h.devices.map(d => (d.id === e.id ? { ...d, state: e.state } : d)) })
      }
      source.onerror = () => {
        setOffline(true)
        void load()
        if (source.readyState === EventSource.CLOSED && !stopped) { clearTimeout(retry); retry = window.setTimeout(open, 3000) }
      }
    }
    open()
    return () => { stopped = true; clearTimeout(retry); source.close() }
  }, [])

  if (!home) return offline ? <main className="gate"><h1>Atelier Home</h1><Problem>Can't reach your Atelier Home server. Trying again.</Problem></main> : null
  if (editing) return <PlanEditor start={editing.plan} floor={editing.floorId} notice={editing.notice} onClose={() => { setEditing(null); setTab('map') }} />

  const show = (id: string) => { const d = home.devices.find(x => x.id === id); setDevice(id); setRoom(d?.roomId ?? null); setTab('map') }
  return (
    <div className="app">
      <header className="bar">
        <strong className="home-name">{home.name}</strong>
        <nav aria-label="Main">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              <Icon name={id} />{label}{id === 'chat' && home.approvals.length > 0 && <span className="count" aria-label={`${home.approvals.length} waiting for you`}>{home.approvals.length}</span>}
            </button>
          ))}
        </nav>
      </header>
      {offline && <p className="offline" role="status">Not connected to your home. What you see may be out of date.</p>}
      {tab !== 'chat' && <div className="approvals-top"><Approvals list={home.approvals} /></div>}
      {tab === 'map' && (home.plan.floors.length
        ? <MapPage home={home} room={room} setRoom={setRoom} device={device} setDevice={setDevice} onEdit={floorId => setEditing({ plan: home.plan, floorId })} />
        : <Welcome home={home} onPlan={(plan, notice) => setEditing({ plan, notice })} onSettings={() => setTab('settings')} />)}
      {tab === 'devices' && <DevicesPage home={home} onShow={show} onSettings={() => setTab('settings')} />}
      {tab === 'chat' && <Assistant home={home} onSettings={() => setTab('settings')} />}
      {tab === 'settings' && <SettingsPage home={home} user={user} onSignedOut={onSignedOut} />}
    </div>
  )
}

export function Approvals({ list }: { list: Approval[] }) {
  // Always on the page, even with an empty list: a request that fails is already off the list when its error arrives.
  const { busy, error, run, setError } = useAction()
  return (
    <>
      {list.map(a => (
        <section key={a.id} className="approval" aria-label="Needs your approval">
          <p><strong>{a.label}?</strong> The assistant wants to do this. {a.reason}</p>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={() => void run(() => api.decide(a.id, true))}>{a.label}</button>
            <button type="button" disabled={busy} onClick={() => void run(() => api.decide(a.id, false))}>Don't</button>
          </div>
        </section>
      ))}
      {error && <section className="approval failed" role="alert"><p><strong>That didn't work.</strong> {error}</p><button type="button" onClick={() => setError(null)}>OK</button></section>}
    </>
  )
}

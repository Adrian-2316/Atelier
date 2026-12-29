import { useState } from 'react'
import { MODELS } from '../../shared/types.ts'
import type { HomeSnapshot } from '../../shared/types.ts'
import { api } from './api.ts'
import { Problem, useAction } from './ui.tsx'

export function SettingsPage({ home, user, onSignedOut }: { home: HomeSnapshot; user: string; onSignedOut: () => Promise<void> }) {
  return (
    <main className="page narrow settings">
      <h1>Settings</h1>
      <HomeName home={home} />
      <Claude home={home} />
      <HomeAssistant home={home} />
      <section><h2>On your phone</h2><p>Open this address on your phone, then choose "Add to Home screen" or "Install app" in the browser's menu. Atelier Home then opens like any other app.</p></section>
      <section><h2>Account</h2><p>Signed in as {user}.</p><button type="button" onClick={() => void api.logout().finally(onSignedOut)}>Sign out</button></section>
    </main>
  )
}

function HomeName({ home }: { home: HomeSnapshot }) {
  const [name, setName] = useState(home.name)
  const { busy, error, run } = useAction()
  return (
    <section><h2>Home</h2>
      <form onSubmit={e => { e.preventDefault(); void run(() => api.rename(name)) }}>
        <label>Name<input value={name} maxLength={60} required onChange={e => setName(e.target.value)} /></label>
        <button disabled={busy || name === home.name}>Save name</button><Problem>{error}</Problem>
      </form></section>
  )
}

function Claude({ home }: { home: HomeSnapshot }) {
  const { ai, chatModel, planModel } = home.status
  const [key, setKey] = useState('')
  const { busy, error, run } = useAction()
  const choose = (field: string, label: string, value: string) => (
    <label>{label}<select value={value} disabled={busy} onChange={e => void run(() => api.settings({ [field]: e.target.value }))}>{MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
  )
  return (
    <section><h2>Claude</h2>
      <p>Reads your floor plan and runs the assistant. {ai ? 'Your API key is saved.' : 'Create an API key in the Claude Console and paste it here.'}</p>
      <form onSubmit={e => { e.preventDefault(); void run(async () => { await api.settings({ anthropicKey: key }); setKey('') }) }}>
        <label>{ai ? 'Replace the API key' : 'Anthropic API key'}<input type="password" autoComplete="off" value={key} placeholder="sk-ant-" onChange={e => setKey(e.target.value)} /></label>
        <div className="actions"><button className={ai ? '' : 'primary'} disabled={busy || !key}>Save key</button>{ai && <button type="button" className="quiet" disabled={busy} onClick={() => void run(() => api.settings({ anthropicKey: null }))}>Remove key</button>}</div>
      </form>
      {choose('chatModel', 'Model for the assistant', chatModel)}
      {choose('planModel', 'Model for reading plans', planModel)}
      <p className="hint">The key stays on your server, encrypted. When you use these features, your floor plan, messages and device states go to Anthropic.</p>
      <Problem>{error}</Problem></section>
  )
}

function HomeAssistant({ home }: { home: HomeSnapshot }) {
  const ha = home.status.homeAssistant
  const [url, setUrl] = useState(ha.url ?? 'http://homeassistant.local:8123')
  const [token, setToken] = useState('')
  const { busy, error, run } = useAction()
  return (
    <section><h2>Home Assistant</h2>
      <p>Atelier Home reaches your lights, heating, boiler and other devices through Home Assistant, which works with most brands. {!ha.configured && 'In Home Assistant, open your profile, then Security, and create a long-lived access token.'}</p>
      {ha.configured ? (
        <><p className={ha.connected ? 'good' : 'problem'}>{ha.connected ? `Connected to ${ha.url}.` : ha.error ?? 'Connecting.'}</p>
          <button type="button" disabled={busy} onClick={() => void run(() => api.settings({ homeAssistant: null }))}>Disconnect</button></>
      ) : (
        <form onSubmit={e => { e.preventDefault(); void run(async () => { await api.settings({ homeAssistant: { url, token } }); setToken('') }) }}>
          <label>Address<input type="url" value={url} required onChange={e => setUrl(e.target.value)} /></label>
          <label>Access token<input type="password" autoComplete="off" value={token} required onChange={e => setToken(e.target.value)} /></label>
          <button className="primary" disabled={busy}>{busy ? 'Connecting' : 'Connect'}</button>
        </form>
      )}
      <Problem>{error}</Problem></section>
  )
}

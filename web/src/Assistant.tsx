import { useEffect, useRef, useState } from 'react'
import type { ChatItem, HomeSnapshot } from '../../shared/types.ts'
import { api } from './api.ts'
import type { ApiError } from './api.ts'
import { Approvals } from './App.tsx'
import { Problem, useAction } from './ui.tsx'

export function Assistant({ home, onSettings }: { home: HomeSnapshot; onSettings: () => void }) {
  const [items, setItems] = useState<ChatItem[] | null>(null)
  const [text, setText] = useState('')
  const { busy: sending, error, run } = useAction()
  const busy = sending || home.chatBusy
  const end = useRef<HTMLDivElement>(null)
  const waiting = home.approvals.length
  // Also catches up when you come back while it is still answering, or when someone uses the chat on another screen.
  useEffect(() => { if (!sending) api.chat().then(setItems, () => setItems(i => i ?? [])) }, [waiting, home.chatBusy, sending])
  // In braces: newer browsers return a promise here, and React would take it for a cleanup function.
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [items, busy, waiting])

  const send = (message: string) => {
    if (!message.trim() || busy) return
    setText('')
    setItems(i => [...(i ?? []), { role: 'user', text: message.trim() }])
    void run(async () => {
      try { await api.ask(message.trim(), item => setItems(i => [...(i ?? []), item])) } catch (e) {
        if ((e as ApiError).status !== 502) setText(t => t || message) // it never reached the assistant
        throw e
      }
    })
  }
  const heat = home.devices.find(d => d.kind === 'boiler' || d.kind === 'thermostat')
  const ideas = ['What is on right now?', 'Turn off all the lights', ...(heat ? [`How is the ${heat.name.toLowerCase()} doing?`] : [])]

  if (!home.status.ai) return (
    <main className="page narrow"><h1>Assistant</h1>
      <p className="callout">The assistant runs on Claude and needs your Anthropic API key. <button type="button" className="link" onClick={onSettings}>Add it in Settings</button></p></main>
  )
  return (
    <main className="chat">
      <div className="messages" aria-live="polite">
        {items?.length === 0 && (
          <div className="chat-start"><h1>Ask about your home</h1>
            <p>It can see your rooms and devices, and change them. It asks you first before anything sensitive, such as unlocking a door.</p>
            <div className="actions">{ideas.map(i => <button key={i} type="button" onClick={() => send(i)}>{i}</button>)}</div></div>
        )}
        {items?.map((m, i) => <p key={i} className={`message ${m.role}`}>{m.text}</p>)}
        {busy && <p className="message activity">Thinking</p>}
        <Approvals list={home.approvals} />
        <Problem>{error}</Problem>
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={e => { e.preventDefault(); send(text) }}>
        <textarea rows={1} aria-label="Message" placeholder="Turn the heating down to 19" maxLength={4000} value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text) } }} />
        <button className="primary" disabled={busy || !text.trim()}>Send</button>
        {items && items.length > 0 && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => { await api.clearChat(); setItems([]) })}>Clear chat</button>}
      </form>
    </main>
  )
}

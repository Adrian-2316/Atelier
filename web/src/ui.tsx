import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { DeviceKind } from '../../shared/types.ts'

const PATHS: Record<DeviceKind | 'map' | 'devices' | 'chat' | 'settings' | 'back' | 'above' | 'plus' | 'minus' | 'reset', ReactNode> = {
  light: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5.9 1 .9 1.7h5.4c0-.7.3-1.2.9-1.7A6 6 0 0 0 12 3Z" /></>,
  switch: <><path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0ZM12 16v5" /></>,
  thermostat: <><path d="M14 14V5a2 2 0 0 0-4 0v9a4 4 0 1 0 4 0Z" /><path d="M12 9v8" /></>,
  boiler: <><path d="M12 3c3 4 5 6 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 1.5.5 2.5 1.5 3C10.5 8.5 11 5.5 12 3Z" /></>,
  sensor: <><path d="M4 15a8 8 0 0 1 16 0M12 15l3.5-4" /><path d="M4 19h16" /></>,
  contact: <><path d="M6 21V4h9v17M4 21h16M15 6l4 2v13" /></>,
  cover: <><path d="M4 4h16M6 4v13h12V4M6 8.3h12M6 12.6h12M12 17v3" /></>,
  lock: <><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></>,
  fan: <><circle cx="12" cy="12" r="1.5" /><path d="M12 10.5C10 7 11 3.5 14 4s2 4-2 6.5M13.5 12c3.5-2 7-1 6.5 2s-4 2-6.5-2M12 13.5c2 3.5 1 7-2 6.5s-2-4 2-6.5M10.5 12C7 14 3.5 13 4 10s4-2 6.5 2" /></>,
  media: <><path d="M4 9v6h4l5 4V5L8 9ZM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" /></>,
  map: <><path d="M4 11 12 4l8 7v9H4ZM12 12v8M12 15h8" /></>,
  devices: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  chat: <><path d="M4 5h16v11H11l-4 4v-4H4Z" /></>,
  settings: <><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  above: <><path d="M4 4h16v16H4ZM12 4v9M4 13h16" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  reset: <><path d="M5 12a7 7 0 1 0 2.5-5.3L5 9M5 4v5h5" /></>,
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{PATHS[name]}</svg>
}

export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />
}

/** Runs one action at a time and keeps its error, for buttons that talk to the server. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try { await action() } catch (e) { if (alive.current) setError((e as Error).message) } finally { if (alive.current) setBusy(false) }
  }
  return { busy, error, run, setError }
}

export function Problem({ children }: { children: ReactNode }) {
  return children ? <p className="problem" role="alert">{children}</p> : null
}

/** A dialog that opens when it appears. Escape, the Close button or a click outside closes it. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="modal" aria-label={title} onClose={onClose} onClick={e => { if (e.target === ref.current) ref.current?.close() }}>
      <div className="modal-body">
        <header><h2>{title}</h2><button type="button" className="quiet" onClick={() => ref.current?.close()}>Close</button></header>
        {children}
      </div>
    </dialog>
  )
}

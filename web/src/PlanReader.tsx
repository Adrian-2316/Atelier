import { useState } from 'react'
import type { Floor, HomeSnapshot } from '../../shared/types.ts'
import { api } from './api.ts'
import { preparePlan } from './image.ts'
import { Problem, useAction } from './ui.tsx'

export function PlanReader({ home, floorName, onDraft, onSettings }: {
  home: Pick<HomeSnapshot, 'status'>; floorName: string; onDraft: (d: { floor: Floor; measured: boolean }) => void; onSettings?: () => void
}) {
  const [image, setImage] = useState<{ data: string; url: string } | null>(null)
  const [notes, setNotes] = useState('')
  const { busy, error, run } = useAction()
  if (!home.status.ai) return <p className="callout">To read a plan, Atelier Home needs your Anthropic API key. {onSettings && <button type="button" className="link" onClick={onSettings}>Add it in Settings</button>}</p>
  const take = (file: File | undefined) => { if (file) void run(async () => setImage(await preparePlan(file))) }
  return (
    <form className="reader" onSubmit={e => { e.preventDefault(); void run(async () => onDraft(await api.readPlan({ image: image?.data, notes, floorName }))) }}>
      <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); take(e.dataTransfer.files[0]) }}>
        {image ? <img src={image.url} alt="The plan you chose" /> : <span><strong>Choose a floor plan</strong>A photo, scan or screenshot of one floor</span>}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => take(e.target.files?.[0])} />
      </label>
      <label>{image ? 'Anything to add? (optional)' : 'Or describe your home'}
        <textarea rows={3} maxLength={4000} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)}
          placeholder={image ? 'The living room is 5.2 m wide' : 'A hall with a bathroom on the left and a bedroom on the right. At the end, a 25 m² living room with an open kitchen.'} />
      </label>
      <p className="hint">The image and your notes are sent to Anthropic, and use your API credit.</p>
      <Problem>{error}</Problem>
      <button className="primary" disabled={busy || (!image && !notes.trim())}>{busy ? (image || notes ? 'Building the map. This can take a couple of minutes.' : 'Opening the image') : 'Build the map'}</button>
    </form>
  )
}

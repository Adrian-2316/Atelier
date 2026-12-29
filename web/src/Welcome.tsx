import type { HomeSnapshot, Plan } from '../../shared/types.ts'
import { api } from './api.ts'
import { PlanReader } from './PlanReader.tsx'
import { newRoom } from './PlanEditor.tsx'
import { Problem, useAction } from './ui.tsx'

export function Welcome({ home, onPlan, onSettings }: { home: HomeSnapshot; onPlan: (plan: Plan, notice?: string) => void; onSettings: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <main className="page narrow">
      <h1>Add your home</h1>
      <p>Give Claude a floor plan and it builds a 3D map of your home. You can correct it afterwards.</p>
      <PlanReader home={home} floorName="Ground floor" onSettings={onSettings}
        onDraft={({ floor, measured }) => onPlan({ floors: [floor] }, readNotice(measured))} />
      <hr />
      <h2>Other ways to start</h2>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => onPlan({ floors: [{ id: crypto.randomUUID?.().slice(0, 8) ?? `f${Date.now()}`, name: 'Ground floor', rooms: [newRoom([])], openings: [] }] })}>Draw it yourself</button>
        <button type="button" disabled={busy} onClick={() => void run(() => api.sample())}>Try a sample home</button>
      </div>
      <p className="hint">The sample has an invented flat with simulated devices, so you can look around first.</p>
      <Problem>{error}</Problem>
    </main>
  )
}

export const readNotice = (measured: boolean) => measured
  ? 'This is how Claude read your plan. Check the rooms, then save it.'
  : "Your plan has no measurements, so the size is a guess. Correct the total width below, check the rooms, then save it."

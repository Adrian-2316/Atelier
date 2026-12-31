import type { Plan } from '../../shared/types.ts'
import { api } from './api.ts'
import { newRoom } from './PlanEditor.tsx'
import { Problem, useAction } from './ui.tsx'

export function Welcome({ onPlan }: { onPlan: (plan: Plan) => void }) {
  const { busy, error, run } = useAction()
  return (
    <main className="page narrow">
      <h1>Add your home</h1>
      <p>Draw your floor plan room by room, and Atelier Home turns it into a 3D map.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={busy} onClick={() => onPlan({ floors: [{ id: crypto.randomUUID?.().slice(0, 8) ?? `f${Date.now()}`, name: 'Ground floor', rooms: [newRoom([])], openings: [] }] })}>Draw your plan</button>
        <button type="button" disabled={busy} onClick={() => void run(() => api.sample())}>Try a sample home</button>
      </div>
      <p className="hint">The sample has an invented flat with simulated devices, so you can look around first.</p>
      <Problem>{error}</Problem>
    </main>
  )
}

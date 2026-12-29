import type { ChatItem, Command, Device, Discovered, HomeSnapshot, Plan, Floor, Status } from '../../shared/types.ts'

/** A failed request. A status of 0 means the server could not be reached. */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

/** Sends a JSON request to the server and throws an ApiError if it fails. */
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, "Can't reach your Atelier Home server. Check that you're on the same network.")
  }
  const data = await res.json().catch(() => ({ error: `The server answered with error ${res.status}.` }))
  if (!res.ok) throw new ApiError(res.status, data.error)
  return data as T
}

export const api = {
  session: () => call<{ setupNeeded: boolean; user: string | null }>('GET', '/session'),
  setup: (code: string, name: string, password: string) => call('POST', '/setup', { code, name, password }),
  login: (name: string, password: string) => call('POST', '/login', { name, password }),
  logout: () => call('POST', '/logout', {}),
  home: () => call<HomeSnapshot>('GET', '/home'),
  rename: (name: string) => call('PATCH', '/home', { name }),
  sample: () => call('POST', '/home/sample', {}),
  savePlan: (plan: Plan) => call('PUT', '/plan', plan),
  readPlan: (input: { image?: string; notes: string; floorName: string }) => call<{ floor: Floor; measured: boolean }>('POST', '/plan/read', input),
  discover: () => call<Discovered[]>('GET', '/devices/discover'),
  addDevice: (input: Record<string, unknown>) => call<Device>('POST', '/devices', input),
  editDevice: (id: string, input: Record<string, unknown>) => call<Device>('PATCH', `/devices/${id}`, input),
  removeDevice: (id: string) => call('DELETE', `/devices/${id}`),
  command: (id: string, c: Command) => call<Device>('POST', `/devices/${id}/command`, c),
  history: (id: string) => call<{ at: number; value: number }[]>('GET', `/devices/${id}/history?hours=24`),
  settings: (input: Record<string, unknown>) => call<Status>('PUT', '/settings', input),
  chat: () => call<ChatItem[]>('GET', '/chat'),
  clearChat: () => call('DELETE', '/chat'),
  decide: (id: string, approve: boolean) => call('POST', `/approvals/${id}`, { approve }),

  /** Sends a message, and passes on each part of the answer as it arrives. */
  async ask(text: string, onItem: (item: ChatItem) => void) {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
    if (!res.ok || !res.body) throw new ApiError(res.status, (await res.json().catch(() => null))?.error ?? 'The assistant is not available.')
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let rest = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      const lines = (rest + value).split('\n')
      rest = lines.pop()!
      for (const line of lines) {
        const item = JSON.parse(line)
        if (item.error) throw new ApiError(502, item.error)
        onItem(item)
      }
    }
  },
}

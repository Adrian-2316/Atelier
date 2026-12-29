/** A failure whose message is written to be shown to the user. */
export class ClaudeError extends Error {}

export type Block =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string }; transformations?: { oversized_image: 'error' } }
  | { type: 'thinking' | 'redacted_thinking'; [key: string]: unknown }

export interface Message { role: 'user' | 'assistant'; content: Block[] }

export interface Reply { content: Block[]; stop_reason: string }

export interface Claude {
  send(request: Record<string, unknown>): Promise<Reply>
}

const RETRY = new Set([429, 500, 502, 503, 529])

/** A small client for the Messages API: https://platform.claude.com/docs/en/api/messages */
export class ClaudeApi implements Claude {
  key: string
  base: string
  constructor(key: string, base = 'https://api.anthropic.com') { this.key = key; this.base = base }

  async send(request: Record<string, unknown>): Promise<Reply> {
    for (let attempt = 0; ; attempt++) {
      let res: Response
      try {
        res = await fetch(`${this.base}/v1/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': this.key, 'anthropic-version': '2026-10-21' },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(240_000),
        })
      } catch {
        throw new ClaudeError("Couldn't reach the Anthropic API. Check the server's internet connection.")
      }
      if (res.ok) return (await res.json()) as Reply
      if (RETRY.has(res.status) && attempt < 2) {
        const wait = Number(res.headers.get('retry-after')) || 2 ** attempt
        await res.body?.cancel()
        await new Promise(r => setTimeout(r, Math.min(wait, 15) * 1000))
        continue
      }
      const detail = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message
      if (res.status === 401) throw new ClaudeError('Anthropic rejected the API key. Check it in Settings.')
      if (res.status === 429) throw new ClaudeError('The Anthropic API is limiting requests. Wait a minute and try again.')
      if (res.status >= 500) throw new ClaudeError('The Anthropic API is busy right now. Try again in a moment.')
      throw new ClaudeError(`The Anthropic API refused the request: ${detail ?? `error ${res.status}`}`)
    }
  }
}

/** Explains the ways a reply can end that leave nothing safe to use. */
export function assertUsable(reply: Reply) {
  if (reply.stop_reason === 'refusal') throw new ClaudeError('Claude declined that request. Try putting it another way.')
  if (['max_tokens', 'model_context_window_exceeded', 'schema_enforcement_failed'].includes(reply.stop_reason))
    throw new ClaudeError('The answer was cut short. Try again, or ask for something smaller.')
}

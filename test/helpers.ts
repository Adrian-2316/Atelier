import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server/app.ts'

export async function fake(handler: (path: string, body: any, headers: Record<string, any>) => { status?: number; body: unknown }) {
  const calls: { path: string; body: any; headers: Record<string, any> }[] = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const c of req) raw += c
    const body = raw ? JSON.parse(raw) : undefined
    calls.push({ path: req.url!, body, headers: req.headers })
    const out = handler(req.url!, body, req.headers)
    res.writeHead(out.status ?? 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(out.body))
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, close: () => { server.closeAllConnections(); server.close() } }
}

export async function start(options: { anthropicUrl?: string; behindProxy?: boolean } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'app-'))
  const app = createApp({ dataDir, webDir: dataDir, setupCode: '12345678', ...options })
  await new Promise<void>(r => app.server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), cookie, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]!
    const text = await res.text()
    const lines = text.split('\n').filter(Boolean)
    return { status: res.status, body: res.headers.get('content-type')?.includes('ndjson') ? lines.map(l => JSON.parse(l)) : JSON.parse(text) as any }
  }
  return {
    server: app, base, call, dataDir,
    signIn: () => call('POST', '/api/setup', { code: '12345678', name: 'Ada', password: 'correct horse' }),
    forget: () => { cookie = '' },
    close: () => { app.close(); rmSync(dataDir, { recursive: true, force: true }) },
  }
}

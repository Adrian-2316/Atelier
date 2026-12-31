import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { CommandError } from '../shared/devices.ts'
import { parsePlan, PlanError } from '../shared/plan.ts'
import type { HomeSnapshot, Plan, Status } from '../shared/types.ts'
import { Auth, SESSION_DAYS } from './auth.ts'
import { openDb, Settings } from './db.ts'
import { Devices } from './devices.ts'
import { Events } from './events.ts'
import { cleanUrl, HomeAssistant, HomeAssistantError } from './home-assistant.ts'
import { cookie, HttpError, readJson, securityHeaders, sendJson, serveStatic } from './http.ts'
import { SAMPLE_DEVICES, SAMPLE_PLAN } from './sample.ts'
import { Secrets } from './secrets.ts'

export interface Options {
  dataDir: string
  webDir: string
  setupCode?: string
  /** Set when a reverse proxy in front of Atelier Home handles HTTPS. */
  behindProxy?: boolean
}

type Handler = (c: { req: IncomingMessage; res: ServerResponse; params: string[]; query: URLSearchParams; body: () => Promise<Record<string, unknown>> }) => unknown

const COOKIE = 'atelier_session'

export function createApp(o: Options) {
  const db = openDb(o.dataDir)
  const settings = new Settings(db)
  const secrets = new Secrets(o.dataDir, settings)
  const auth = new Auth(db, o.setupCode)
  const events = new Events()

  let plan: Plan = JSON.parse(settings.get('plan') ?? '{"floors":[]}')
  const getPlan = () => plan
  const refresh = () => events.send({ type: 'home', home: home() })

  const devices = new Devices(db, getPlan, (id, state) => events.send({ type: 'state', id, state }), refresh)

  const connectHomeAssistant = () => {
    const url = settings.get('ha_url'), token = secrets.get('ha_token')
    devices.connect(url && token ? new HomeAssistant(url, token) : null)
  }
  connectHomeAssistant()
  devices.start()
  void devices.poll()

  function status(): Status {
    return { homeAssistant: { configured: devices.ha !== null, url: settings.get('ha_url'), connected: devices.haConnected, error: devices.haError } }
  }
  function home(): HomeSnapshot {
    return { name: settings.get('home_name') ?? 'My home', plan, devices: devices.list(), status: status() }
  }
  function savePlan(next: Plan) {
    const before = plan
    plan = next
    settings.set('plan', JSON.stringify(plan))
    devices.replace(before)
    refresh()
  }

  const who = (req: IncomingMessage) =>
    (o.behindProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || req.socket.remoteAddress || 'unknown'
  const setCookie = (res: ServerResponse, token: string, days: number) =>
    res.setHeader('set-cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${days * 86_400}${o.behindProxy ? '; Secure' : ''}`)

  const open: [string, RegExp, Handler][] = [
    ['GET', /^\/api\/session$/, ({ req }) => ({ setupNeeded: auth.setupNeeded(), user: auth.user(cookie(req, COOKIE))?.name ?? null })],
    ['POST', /^\/api\/setup$/, async ({ req, res, body }) => {
      const b = await body()
      setCookie(res, await auth.setup(who(req), b.code, b.name, b.password), SESSION_DAYS)
      return {}
    }],
    ['POST', /^\/api\/login$/, async ({ req, res, body }) => {
      const b = await body()
      setCookie(res, await auth.login(who(req), b.name, b.password), SESSION_DAYS)
      return {}
    }],
  ]

  const guarded: [string, RegExp, Handler, number?][] = [
    ['POST', /^\/api\/logout$/, ({ req, res }) => { auth.logout(cookie(req, COOKIE)); setCookie(res, '', 0); return {} }],
    ['GET', /^\/api\/home$/, () => home()],
    ['GET', /^\/api\/events$/, ({ res }) => { events.add(res) }],
    ['PATCH', /^\/api\/home$/, async ({ body }) => {
      const { name } = await body()
      if (typeof name !== 'string' || !name.trim()) throw new HttpError(400, 'Give your home a name.')
      settings.set('home_name', name.trim().slice(0, 60))
      refresh()
      return {}
    }],
    ['POST', /^\/api\/home\/sample$/, async () => {
      if (plan.floors.length) throw new HttpError(409, 'Your home already has a plan.')
      savePlan(structuredClone(SAMPLE_PLAN))
      for (const d of SAMPLE_DEVICES) await devices.add({ ...d, source: 'simulated', floorId: 'sample' })
      refresh()
      return {}
    }],
    ['PUT', /^\/api\/plan$/, async ({ body }) => { savePlan(parsePlan(await body())); return {} }, 2_000_000],

    ['GET', /^\/api\/devices\/discover$/, () => devices.discover()],
    ['POST', /^\/api\/devices$/, async ({ body }) => { const d = await devices.add(await body()); refresh(); return d }],
    ['PATCH', /^\/api\/devices\/([\w-]+)$/, async ({ params, body }) => { const d = devices.edit(params[0]!, await body()); refresh(); return d }],
    ['DELETE', /^\/api\/devices\/([\w-]+)$/, ({ params }) => { devices.remove(params[0]!); refresh(); return {} }],
    ['POST', /^\/api\/devices\/([\w-]+)\/command$/, async ({ params, body }) => devices.command(params[0]!, await body())],
    ['GET', /^\/api\/devices\/([\w-]+)\/history$/, ({ params, query }) => devices.history(params[0]!, Math.min(720, Math.max(1, Number(query.get('hours')) || 24)))],

    ['PUT', /^\/api\/settings$/, async ({ body }) => {
      const b = await body()
      if (b.homeAssistant === null) {
        settings.set('ha_url', null)
        secrets.set('ha_token', null)
        connectHomeAssistant()
      } else if (b.homeAssistant && typeof b.homeAssistant === 'object') {
        const { url, token } = b.homeAssistant as { url?: unknown; token?: unknown }
        if (typeof url !== 'string' || typeof token !== 'string' || !/^[\x21-\x7e]{10,2000}$/.test(token.trim())) throw new HttpError(400, 'Enter the address and the access token.')
        const address = cleanUrl(url)
        await new HomeAssistant(address, token.trim()).discover() // only save what works
        settings.set('ha_url', address)
        secrets.set('ha_token', token.trim())
        connectHomeAssistant()
        await devices.poll()
      }
      refresh()
      return status()
    }],
  ]

  const server = createServer(async (req, res) => {
    securityHeaders(res)
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Not allowed.')
        return await serveStatic(o.webDir, decodeURIComponent(url.pathname), res)
      }
      if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new HttpError(403, 'That request came from another site.')
      const match = (routes: [string, RegExp, Handler, number?][]) => routes.find(([m, p]) => m === req.method && p.test(url.pathname))
      let route = match(open)
      if (!route) {
        if (!auth.user(cookie(req, COOKIE))) throw new HttpError(401, 'Sign in first.')
        route = match(guarded)
      }
      if (!route) throw new HttpError(404, 'Not found.')
      const result = await route[2]({
        req, res, params: route[1].exec(url.pathname)!.slice(1), query: url.searchParams, body: () => readJson(req, route[3] ?? 100_000),
      })
      if (!res.headersSent) sendJson(res, 200, result ?? {})
    } catch (error) {
      const { status, message } = publicMessage(error)
      if (res.headersSent) return void res.end()
      sendJson(res, status, { error: message })
    }
  })

  return {
    server, auth, devices,
    close() {
      devices.stop()
      events.close()
      server.closeAllConnections()
      server.close()
      db.close()
    },
  }
}

/** Turns an error into a status and message to send back. Unexpected errors are logged, not shown. */
function publicMessage(error: unknown): { status: number; message: string } {
  if (error instanceof HttpError) return { status: error.status, message: error.message }
  if (error instanceof PlanError || error instanceof CommandError) return { status: 400, message: error.message }
  if (error instanceof HomeAssistantError) return { status: 502, message: error.message }
  if (error instanceof URIError || (error as { code?: string })?.code === 'ERR_INVALID_URL') return { status: 400, message: "That request isn't valid." }
  console.error(error)
  return { status: 500, message: 'Something went wrong on the server. Its console has the details.' }
}

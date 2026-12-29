import type { ServerResponse } from 'node:http'
import type { ServerEvent } from '../shared/types.ts'

/** Pushes changes to every open screen. */
export class Events {
  clients = new Set<ServerResponse>()
  /** A comment line every 25 seconds keeps idle connections open. */
  timer = setInterval(() => { for (const client of this.clients) client.write(': still here\n\n') }, 25_000).unref()

  add(res: ServerResponse) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
    res.write('retry: 2000\n\n')
    this.clients.add(res)
    res.on('close', () => this.clients.delete(res))
  }
  send(event: ServerEvent) {
    const line = `data: ${JSON.stringify(event)}\n\n`
    for (const client of this.clients) client.write(line)
  }
  close() {
    clearInterval(this.timer)
    for (const client of this.clients) client.end()
  }
}

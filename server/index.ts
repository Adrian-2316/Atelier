import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { createApp } from './app.ts'

const port = Number(process.env.PORT) || 4600
// Every interface by default, so a phone on the same Wi-Fi can connect.
const host = process.env.HOST || '0.0.0.0'
const app = createApp({
  dataDir: resolve(process.env.DATA_DIR || 'data'),
  webDir: resolve(import.meta.dirname, '../dist'),
  anthropicKey: process.env.ANTHROPIC_API_KEY || undefined,
  behindProxy: process.env.BEHIND_PROXY === 'true',
})

app.server.listen(port, host, () => {
  console.log(`Atelier Home is running at http://localhost:${port}`)
  if (host === '0.0.0.0')
    for (const addresses of Object.values(networkInterfaces()))
      for (const address of addresses ?? []) if (address.family === 'IPv4' && !address.internal) console.log(`On your phone, on the same Wi-Fi: http://${address.address}:${port}`)
  if (app.auth.setupNeeded()) console.log(`\nSetup code: ${app.auth.setupCode}\nYou need it once, to create your account.\n`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { app.close(); process.exit(0) })

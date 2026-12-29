import { build, context } from 'esbuild'
import { cp, mkdir, rm } from 'node:fs/promises'

const watch = process.argv.includes('--watch')
await rm('dist', { recursive: true, force: true })
await mkdir('dist', { recursive: true })
await cp('web/public', 'dist', { recursive: true })

const options = {
  entryPoints: { app: 'web/src/main.tsx' },
  bundle: true,
  outdir: 'dist',
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch,
  external: ['/fonts/*'],
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
  logLevel: 'info',
}
if (watch) await (await context(options)).watch()
else await build(options)

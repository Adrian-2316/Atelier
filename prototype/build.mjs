// Builds the prototype into one HTML file that opens without a server.
import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const { outputFiles } = await build({
  entryPoints: ['prototype/main.tsx'], bundle: true, write: false, outdir: 'dist', format: 'iife', target: 'es2022', jsx: 'automatic', minify: true,
  loader: { '.ttf': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'fonts', setup: b => b.onResolve({ filter: /^\/fonts\// }, a => ({ path: resolve(`web/public${a.path}`) })) }],
})
const text = ext => outputFiles.find(f => f.path.endsWith(ext)).text
const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Atelier Home prototype</title>
<meta name="claude:search" content="Interactive design prototype for a smart home app. Set the scale of a floor plan picture, draw rooms over it, type exact wall lengths, hang radiators on walls and watch the home rise in 3D. The flat is invented.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${text('.css')}</style></head>
<body><div id="root"></div><script>${text('.js').replaceAll('</script', '<\\/script')}</script></body></html>
`
await mkdir('dist', { recursive: true })
await writeFile('dist/prototype.html', page)
console.log(`dist/prototype.html, ${Math.round(page.length / 1024)} kB. Open it in a browser.`)

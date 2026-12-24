import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

// Gzipped bytes an app ships for each import, peer dependencies left out. Each
// budget is the size when it was last set plus 10%. If a change is worth more,
// raise the number in the same pull request.
const BUDGETS = [{ code: "export * from './dist/index.js'", js: 2622 }]

let over = false
for (const { code, js } of BUDGETS) {
  const { outputFiles } = await build({
    stdin: { contents: code, resolveDir: path.join(import.meta.dirname, '..') },
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    outdir: '/',
    external: ['react'],
  })
  const actual = outputFiles
    .filter((file) => file.path.endsWith('.js'))
    .reduce((sum, file) => sum + gzipSync(file.contents).length, 0)
  if (actual > js) over = true
  console.log(
    `${actual > js ? 'OVER' : 'ok'}  ${actual} of ${js} bytes of .js: ${code}`,
  )
}
if (over) process.exitCode = 1

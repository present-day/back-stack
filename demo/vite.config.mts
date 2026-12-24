import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const from = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  root: from('.'),
  // Relative, so the page works from the GitHub Pages subpath.
  base: './',
  resolve: {
    alias: { '@present-day/back-stack': from('../src/index.ts') },
  },
  build: {
    outDir: from('../demo-dist'),
    emptyOutDir: true,
    target: 'esnext',
  },
})

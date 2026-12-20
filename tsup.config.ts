import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { history: 'src/history/index.ts' },
  format: ['esm', 'cjs'],
  dts: {
    // tsup's declaration build injects `baseUrl`, which TypeScript 6 rejects as
    // deprecated (TS5101).
    compilerOptions: { ignoreDeprecations: '6.0' },
  },
  sourcemap: true,
  clean: true,
  external: ['react'],
  banner: { js: '"use client";' },
})

import { fileURLToPath } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/**
 * Tests of pure logic, run in plain Node: a simulated browser (jsdom) costs about 5 s to set up per file, far more than
 * they take. searchMarker.test.ts stays out: its module loads MapLibre and uses requestAnimationFrame. The scripts'
 * tests check the files they prepared.
 */
const UNIT_TESTS = ['src/lib/**/!(searchMarker).test.ts', 'src/services/**/*.test.ts', 'scripts/**/*.test.mjs']

/**
 * MapLibre's own file: over half the app's code, changing only with its version. Apart, the browser keeps it in its
 * cache from one release of the app to the next; its name, a hash of its content, stays the same until then.
 */
const MAPLIBRE_CHUNK = 'maplibre'

/** Vite's usual size limit for a file of code, in kB of 1000 bytes: past it, the file should be split. */
const CHUNK_SIZE_LIMIT_KB = 500
const BYTES_PER_KB = 1000

/**
 * Vite's size warning, for every file of code but MapLibre's, which cannot be made smaller: Vite's own limit applies
 * to all files at once, and raising it would hide the others growing too.
 */
function chunkSizeWarning(): Plugin {
  return {
    name: 'chunk-size-warning',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        const kb = file.type === 'chunk' ? file.code.length / BYTES_PER_KB : 0
        if (file.type === 'chunk' && file.name !== MAPLIBRE_CHUNK && kb > CHUNK_SIZE_LIMIT_KB) {
          this.warn(
            `${file.fileName} is ${Math.round(kb)} kB, over ${CHUNK_SIZE_LIMIT_KB} kB: load part of it on demand`,
          )
        }
      }
    },
  }
}

/** Where the dev server forwards `/api` calls (the backend container in Docker). */
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8080'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), chunkSizeWarning()],
  resolve: {
    // `@/…` points to src/, as expected by shadcn/ui (components.json).
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: MAPLIBRE_CHUNK, test: /node_modules[\\/]maplibre-gl[\\/]/ },
            // The other libraries change less often than the app too: React with its router, then the rest (Radix,
            // i18next…), two files under the size limit.
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
    // Checked by chunkSizeWarning instead, MapLibre's file aside.
    chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
  },
  server: {
    // Listen on every interface so the dev server is reachable from outside its container.
    host: true,
    port: Number(process.env.FRONTEND_PORT ?? 5173),
    strictPort: true,
    // Same-origin proxy: the browser only talks to Vite, so no CORS setup is needed.
    proxy: {
      '/api': apiProxyTarget,
    },
  },
  // Each project inherits the options above. The setup file stays in `dom` only: set here, it would be added to both.
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: UNIT_TESTS,
        },
      },
      {
        test: {
          name: 'dom',
          // A simulated browser, so React components can render in Node.
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: UNIT_TESTS,
          setupFiles: ['./src/test/setup.ts'],
        },
      },
    ],
  },
})

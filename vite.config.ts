import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  // Relative asset paths, so the built site works from a GitHub Pages subfolder, another host, or a custom domain.
  base: './',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  worker: { format: 'es' },
  // three.js alone is about 700 kB, and the app needs it from the first frame, so one larger chunk is expected.
  build: { chunkSizeWarningLimit: 1400 },
  test: {
    environment: 'node',
    // Only the app's tests; scratch scripts in local/ (gitignored) stay out.
    include: ['src/**/*.test.ts'],
    testTimeout: 30_000,
  },
})

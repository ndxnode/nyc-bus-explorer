import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  worker: { format: 'es' },
  plugins: [react()],
  base: './',
  build: {
    target: 'es2022',
    // MapLibre is fetched separately from the analytical views.
    chunkSizeWarningLimit: 1300,
  },
  test: { include: ['tests/**/*.test.ts'] },
})

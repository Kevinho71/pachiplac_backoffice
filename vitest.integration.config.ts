import { defineConfig } from 'vitest/config'

// Pruebas contra PostgreSQL real: requieren `docker compose up -d`.
export default defineConfig({
  test: {
    include: ['backend/src/**/*.int.ts'],
    environment: 'node',
    setupFiles: ['backend/src/test/setup-env.ts'],
    globalSetup: ['backend/src/test/integracion/preparar.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})

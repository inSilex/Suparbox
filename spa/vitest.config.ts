import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Separate from vite.config.ts on purpose: Vitest prefers this file when
// present, and the app build config stays untouched.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globalSetup: ['./src/test/globalSetup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // The integration tests (src/test/*.test.ts) share ONE mock server whose
    // state is global (resetMock in beforeEach). With vitest's default file
    // parallelism, a reset in one file can wipe state mid-sequence in another
    // (e.g. an MFA session between request and verify). Serialize files; the
    // whole suite runs in ~1-2s anyway.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
    // Component tests render real pages; give jsdom a bit more room.
    reporters: ['default'],
  },
})
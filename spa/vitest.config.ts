import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { encodeContactEmail } from './src/contactEmail'

// Separate from vite.config.ts on purpose: Vitest prefers this file when
// present, and the app build config stays untouched.
export default defineConfig({
  plugins: [react()],
  // Same globals the app build injects (vite.config.ts), with dummy values —
  // Google-facing code atob()s these; tests mock the network, not the ids.
  define: {
    __GOOGLE_CLIENT_ID__: JSON.stringify(Buffer.from('test-google-client-id').toString('base64')),
    __GOOGLE_CLIENT_SECRET__: JSON.stringify(Buffer.from('test-google-client-secret').toString('base64')),
    // Same global the app build injects (vite.config.ts), with a dummy
    // encoded address — Footer tests assert the runtime decode against it.
    __CONTACT_EMAIL__: JSON.stringify(encodeContactEmail('hello@suparbox.app')),
  },
  test: {
    environment: 'jsdom',
    // The gymbyst api layer reads the worker URL at module load; tests that
    // exercise the real fetch path (retry policy) need it configured.
    env: {
      VITE_GYMBYST_WORKER_URL: 'https://gymbyst.test.example',
    },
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
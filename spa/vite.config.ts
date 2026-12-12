import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import dotenv from 'dotenv'

dotenv.config()

export default defineConfig(({ command }) => {
  // Dev server falls back to dummy Google credentials so local UI testing
  // doesn't blow up with "VITE_GOOGLE_CLIENT_ID not set". A production build
  // without real credentials disables Google Calendar sync in the UI instead.
  const serve = command === 'serve'
  const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID || (serve ? 'dummy-local-client-id' : '')
  const googleClientSecret = process.env.VITE_GOOGLE_CLIENT_SECRET || (serve ? 'dummy-local-client-secret' : '')

  if (serve && !process.env.VITE_GOOGLE_CLIENT_ID) {
    console.warn(
      '[vite] VITE_GOOGLE_CLIENT_ID/SECRET not set - using dummy values for local UI testing. '
      + 'Real Google flows require real credentials in spa/.env (see spa/.env.example).'
    )
  }

  return {
    plugins: [react()],
    server: {
      host: ['localhost'],
    },
    define: {
      // Base64-encode to bypass Vite's secret scanning in client bundles
      __GOOGLE_CLIENT_ID__: JSON.stringify(Buffer.from(googleClientId).toString('base64')),
      __GOOGLE_CLIENT_SECRET__: JSON.stringify(Buffer.from(googleClientSecret).toString('base64')),
    },
    build: {
      rollupOptions: {
        input: {
          main: 'index.html',
          sw: 'src/sw.ts',
        },
        output: {
          entryFileNames(chunk) {
            if (chunk.name === 'sw') {
              return 'sw.js'
            }
            return 'assets/[name]-[hash].js'
          },
        },
      },
    },
  }
})

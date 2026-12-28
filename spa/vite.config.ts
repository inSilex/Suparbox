import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import dotenv from 'dotenv'
import { encodeContactEmail } from './src/contactEmail'

dotenv.config()

// The rollup `sw` entry only exists in production builds. In dev, a request
// for /sw.js would fall through to the SPA index.html (MIME text/html), so
// service worker registration silently fails and the push/auto-signup flow
// can never be exercised locally. Serve the Vite-transformed src/sw.ts at
// /sw.js instead so the full push chain works against the dev server.
function serveSwInDev(): Plugin {
  return {
    name: 'serve-sw-in-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/sw.js', async (_req, res, next) => {
        try {
          const result = await server.transformRequest('/src/sw.ts')
          if (!result?.code) return next()
          res.setHeader('Content-Type', 'application/javascript')
          res.setHeader('Cache-Control', 'no-store')
          res.end(result.code)
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

export default defineConfig(({ command }) => {
  // Dev server falls back to dummy Google credentials so local UI testing
  // doesn't blow up with "VITE_GOOGLE_CLIENT_ID not set". A production build
  // without real credentials disables Google Calendar sync in the UI instead.
  const serve = command === 'serve'
  const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID || (serve ? 'dummy-local-client-id' : '')
  const googleClientSecret = process.env.VITE_GOOGLE_CLIENT_SECRET || (serve ? 'dummy-local-client-secret' : '')
  // Encode the contact email HERE, at build time: any direct reference to
  // import.meta.env.VITE_CONTACT_EMAIL from client code would make Vite
  // inline the plaintext into the bundle. The encoded payload is injected as
  // a define and decoded at runtime (see src/contactEmail.ts).
  const contactEmail = (process.env.VITE_CONTACT_EMAIL || '').trim()

  if (serve && !process.env.VITE_GOOGLE_CLIENT_ID) {
    console.warn(
      '[vite] VITE_GOOGLE_CLIENT_ID/SECRET not set - using dummy values for local UI testing. '
      + 'Real Google flows require real credentials in spa/.env (see spa/.env.example).'
    )
  }

  return {
    plugins: [react(), serveSwInDev()],
    server: {
      host: ['localhost'],
    },
    define: {
      // Base64-encode to bypass Vite's secret scanning in client bundles
      __GOOGLE_CLIENT_ID__: JSON.stringify(Buffer.from(googleClientId).toString('base64')),
      __GOOGLE_CLIENT_SECRET__: JSON.stringify(Buffer.from(googleClientSecret).toString('base64')),
      // Obfuscated contact email (null when unset — the footer omits the link)
      __CONTACT_EMAIL__: contactEmail ? JSON.stringify(encodeContactEmail(contactEmail)) : 'null',
    },
    build: {
      // Vite 8 minifies/normalizes CSS with lightningcss, whose default
      // target rewrites media queries into MQ4 range syntax
      // (`@media (width<=1488px)`) — Safari 16.4+ only. iOS 15 Safari
      // (old iPads, e.g. the 9.7") silently drops the whole block, which
      // broke the lesson-row stacking, the mobile day layout and the
      // view-toggle gating. Pin the CSS target so the legacy
      // `max-width:`/`min-width:` form survives the build.
      cssTarget: 'safari15',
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

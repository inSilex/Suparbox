import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './ui/App'
import './styles/global.css'

function startApp() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}

// Dev-only: install the in-browser Google mock when ?googleMock=<scenario> is
// set (see src/lib/googleDevMock.ts) BEFORE the app renders — the OAuth code
// exchange fires in the first effect after the consent redirect, so installing
// any later would let that one request hit the real Google. Dynamic import
// keeps production builds free of any of it (import.meta.env.DEV is
// statically false there, so the whole branch is tree-shaken).
if (import.meta.env.DEV) {
  import('./lib/googleDevMock')
    .then((m) => m.maybeInstallDevGoogleMock())
    .catch((e) => console.warn('[googleDevMock] failed to install:', e))
    .finally(startApp)
} else {
  startApp()
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', async () => {
        console.log('[app] checking for service worker support...')
        
        try {
            const swUrl = '/sw.js'
            console.log('[app] attempting to register service worker at:', swUrl)

            const registration = await navigator.serviceWorker.register(swUrl, {
                type: 'module',
            })
            window.__swRegistration = registration

            if (registration.active) {
                console.log('[app] service worker registered and active')
            } else if (registration.installing) {
                console.log('[app] service worker registered, installing...')
                registration.installing.addEventListener('statechange', () => {
                    console.log('[app] SW state:', registration.installing?.state)
                    if (registration.installing?.state === 'installed') {
                        console.log('[app] service worker installed, waiting for activation')
                    } else if (registration.installing?.state === 'activated') {
                        console.log('[app] service worker activated and ready')
                    }
                })
            }

            if (!navigator.serviceWorker.controller) {
                console.log('[app] no active SW controller yet, waiting...')
                navigator.serviceWorker.ready.then(() => {
                    console.log('[app] service worker is now controlling the page')
                })
            } else {
                console.log('[app] service worker already controlling the page')
            }

            // Listen for updates
            navigator.serviceWorker.addEventListener('updatefound', () => {
                console.log('[app] new service worker version found')
                const newSW = registration.installing
                if (newSW) {
                    newSW.addEventListener('statechange', () => {
                        console.log('[app] SW state change:', newSW.state)
                    })
                }
            })

        } catch (err) {
            console.error('[app] failed to register service worker:', err)
        }
    });
} else {
    console.warn('[app] service workers not supported in this browser')
}


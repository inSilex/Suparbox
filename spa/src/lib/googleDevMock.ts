// Dev-only: installs the shared Google fetch mock (src/lib/googleMock.ts) in a
// real browser, so the full sync + error flows can be exercised locally with
// dummy credentials — no real Google account, no token revocation required.
//
// Enable via the URL (persists in localStorage until turned off):
//   http://localhost:5173/?googleMock=invalid-session
//   http://localhost:5173/?googleMock=off
// Or from the console:
//   localStorage.setItem('suparbox.googleMock', 'server-error')
//
// Scenarios:
//   ok                healthy Google (connect, refresh, sync all succeed)
//   invalid-session   a truly dead session: refresh_token grant returns
//                     invalid_grant AND the stale access token gets 401 from
//                     the Calendar API — the expired-session flow: error toast
//                     + alert, stored credentials auto-cleared on discovery
//   server-error      refresh returns a transient 500 — credentials survive,
//                     user must Dismiss
//   event-auth-error  sync (event creation) returns 401
//
// While active, window.__suparboxGoogleDevMock exposes:
//   setScenario(name)   flip the scenario live (no reload needed)
//   expireSession()     age the stored access-token expiry so the next load
//                       forces a refresh — combine with invalid-session to
//                       trigger the invalid_grant flow after a reload
//   calls / callsTo(f)  inspect every mocked Google fetch
//
// The OAuth consent screen is simulated too: useSync asks rewriteAuthUrl()
// before navigating to accounts.google.com, and we bounce back to the app
// with a fake auth code that the mocked token endpoint exchanges normally.

import { createGoogleMockHandler, type GoogleMockOptions } from './googleMock'
import { saveGoogleTokenExpiry } from '../services/syncStorage'

const STORAGE_KEY = 'suparbox.googleMock'
const GOOGLE_CONSENT_PREFIX = 'https://accounts.google.com/'

export type GoogleMockScenario = 'ok' | 'invalid-session' | 'server-error' | 'event-auth-error'

const SCENARIOS: Record<GoogleMockScenario, GoogleMockOptions> = {
  'ok': {},
  // A truly dead session fails everywhere: refresh says invalid_grant AND
  // the stale access token gets 401 from the Calendar API — which is what
  // drives the discovery + auto-clear flow (sync falls back to the stale
  // token after a refresh failure, so the events 401 is the real trigger).
  'invalid-session': { refresh: 'invalid-session', events: 'auth-error' },
  'server-error': { refresh: 'server-error' },
  'event-auth-error': { events: 'auth-error' },
}

// Shown in the activation banner so the preconditions of each scenario are
// obvious — several of them only fire when a stored session exists.
const SCENARIO_HINTS: Record<GoogleMockScenario, string> = {
  'ok': 'Everything succeeds: connect, sync and disconnect all work with dummy credentials.',
  'invalid-session':
    'Simulates a DEAD stored session. With no stored session there is nothing to invalidate:\n' +
    '  1. connect (the exchange succeeds — that is expected),\n' +
    '  2. then expireSession() + reload: the load-time refresh gets invalid_grant,\n' +
    '     the dead credentials are auto-cleared and the error surfaces.',
  'server-error': 'Transient 500s: refresh fails but credentials survive (Dismiss required to clear).',
  'event-auth-error': 'Sync calls 401 (events only); the refresh path still works.',
}

function isScenario(value: string | null): value is GoogleMockScenario {
  return value !== null && Object.prototype.hasOwnProperty.call(SCENARIOS, value)
}

let installed = false

export function maybeInstallDevGoogleMock(): void {
  if (installed || !import.meta.env.DEV) return

  // A ?googleMock= param in the URL wins and persists for future reloads.
  const requested = new URLSearchParams(window.location.search).get('googleMock')
  if (requested !== null) {
    if (requested === 'off') {
      localStorage.removeItem(STORAGE_KEY)
      return
    }
    if (!isScenario(requested)) {
      console.warn(
        `[googleDevMock] Unknown scenario "${requested}". ` +
        `Known: ${Object.keys(SCENARIOS).join(', ')} (or "off" to disable).`
      )
      return
    }
    localStorage.setItem(STORAGE_KEY, requested)
  }

  const scenario = localStorage.getItem(STORAGE_KEY)
  if (!isScenario(scenario)) return

  install(scenario)
}

function install(scenario: GoogleMockScenario): void {
  installed = true
  const originalFetch = window.fetch.bind(window)
  let handler = createGoogleMockHandler(SCENARIOS[scenario], originalFetch)

  const api = {
    scenario,
    /** Flip the scenario live; persists for future reloads. */
    setScenario(next: string) {
      if (!isScenario(next)) {
        console.warn(
          `[googleDevMock] Unknown scenario "${next}". Known: ${Object.keys(SCENARIOS).join(', ')}.`
        )
        return
      }
      handler = createGoogleMockHandler(SCENARIOS[next], originalFetch)
      api.scenario = next
      localStorage.setItem(STORAGE_KEY, next)
      console.info(`[googleDevMock] scenario -> ${next} (call history reset)`)
    },
    /** Age the stored access-token expiry so the next load forces a refresh. */
    async expireSession() {
      await saveGoogleTokenExpiry(Date.now() - 60_000)
      console.info('[googleDevMock] access token expiry aged — reload to force the refresh')
    },
    /** Simulated consent: bounce accounts.google.com back to the app with a code. */
    rewriteAuthUrl(url: string): string {
      if (url.startsWith(GOOGLE_CONSENT_PREFIX)) {
        return `${window.location.origin}/?code=mock-google-auth-code`
      }
      return url
    },
    get calls() {
      return handler.calls
    },
    callsTo: (fragment: string) => handler.callsTo(fragment),
  }

  // Everything Google goes through the mock; everything else falls through to
  // the real network (handled inside the shared core via `passthrough`).
  window.fetch = handler.fetch as typeof window.fetch

  ;(window as any).__suparboxGoogleDevMock = api

  console.info(
    `[googleDevMock] ACTIVE (scenario: ${scenario}) — Google traffic is mocked, everything else hits the network.\n` +
    `  __suparboxGoogleDevMock.setScenario('ok' | 'invalid-session' | 'server-error' | 'event-auth-error')\n` +
    `  __suparboxGoogleDevMock.expireSession() — age the token, then reload\n` +
    `  ?googleMock=off — disable\n` +
    `  Scenario hint: ${SCENARIO_HINTS[scenario]}`
  )
}

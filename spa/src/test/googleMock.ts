// Fetch-level mock of every Google service the app talks to:
//   - oauth2.googleapis.com/token     (PKCE code exchange + refresh_token grant)
//   - oauth2.googleapis.com/revoke    (token revocation on reconnect)
//   - www.googleapis.com/calendar/v3  (calendar list/create, event create/delete)
//
// This is the seam for testing the Google Calendar connection end to end in
// jsdom: install it, seed syncStorage (fake-indexeddb) with whatever stored
// session state you want, then drive the real hooks/App.
//
//   const google = installGoogleMock({ refresh: 'invalid-session' })
//   ...
//   vi.unstubAllGlobals()   // in afterEach
//
//   expect(google.callsTo('refresh_token')).toHaveLength(1)

import { vi } from 'vitest'

export interface GoogleMockOptions {
  /** Behavior of the refresh_token grant. Default 'ok'.
   *  'server-error' = transient 500 (the refresh token is NOT provably dead). */
  refresh?: 'ok' | 'invalid-session' | 'server-error'
  /** Behavior of the authorization_code exchange (OAuth return trip). Default 'ok'. */
  exchange?: 'ok' | 'invalid-session'
  /** Behavior of event creation (the main sync call). Default 'ok'. */
  events?: 'ok' | 'auth-error'
}

export interface GoogleCall {
  url: string
  method: string
  body: any
}

export interface GoogleMockHandle {
  /** Every Google fetch the code made, in order. */
  calls: GoogleCall[]
  /** Filter calls by URL fragment (e.g. '/events', 'oauth2.googleapis.com/token'). */
  callsTo: (fragment: string) => GoogleCall[]
}

/** Minimal Response stand-in — the app code only uses ok/status/json(). */
function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

let counter = 1

export function installGoogleMock(options: GoogleMockOptions = {}): GoogleMockHandle {
  const { refresh = 'ok', exchange = 'ok', events = 'ok' } = options
  const calls: GoogleCall[] = []

  const mock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    const method = (init.method || 'GET').toUpperCase()
    let body: any
    try {
      body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    } catch {
      body = undefined
    }
    calls.push({ url, method, body })

    // -- OAuth endpoints ----------------------------------------------------
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      if (body?.grant_type === 'refresh_token') {
        if (refresh === 'invalid-session') {
          return jsonResponse(400, { error: 'invalid_grant', error_description: 'Invalid - Expired token.' })
        }
        if (refresh === 'server-error') {
          return jsonResponse(500, { error: 'temporarily_unavailable', error_description: 'Server error.' })
        }
        return jsonResponse(200, {
          access_token: `fresh-access-${counter++}`,
          expires_in: 3600,
          refresh_token: 'rotated-refresh-token',
        })
      }
      if (body?.grant_type === 'authorization_code') {
        if (exchange === 'invalid-session') {
          return jsonResponse(400, { error: 'invalid_grant', error_description: 'Invalid verification code.' })
        }
        return jsonResponse(200, {
          access_token: `fresh-access-${counter++}`,
          refresh_token: 'new-refresh-token',
          expires_in: 3600,
        })
      }
    }
    if (url.startsWith('https://oauth2.googleapis.com/revoke')) {
      return jsonResponse(200, {})
    }

    // -- Calendar API ---------------------------------------------------------
    if (url.startsWith('https://www.googleapis.com/calendar/v3')) {
      if (url.includes('/users/me/calendarList')) {
        return jsonResponse(200, { items: [{ id: 'existing-cal', summary: 'Arbox' }] })
      }
      if (method === 'POST' && /\/calendars\/[^/]+\/events$/.test(url)) {
        if (events === 'auth-error') {
          return jsonResponse(401, {
            error: {
              code: 401,
              message: 'Invalid Credentials',
              errors: [{ message: 'Invalid Credentials', domain: 'global', reason: 'authError' }],
            },
          })
        }
        return jsonResponse(200, { id: `gcal-event-${counter++}`, status: 'confirmed' })
      }
      if (method === 'POST' && url.endsWith('/calendars')) {
        return jsonResponse(200, { id: 'new-cal', summary: 'Arbox' })
      }
      if (method === 'DELETE' && url.includes('/events/')) {
        return jsonResponse(204, {})
      }
    }

    throw new Error(`[googleMock] Unmocked Google fetch: ${method} ${url}`)
  })

  vi.stubGlobal('fetch', mock)

  return {
    calls,
    callsTo: (fragment) => calls.filter((c) => c.url.includes(fragment)),
  }
}
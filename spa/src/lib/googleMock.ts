// Fetch-level mock of every Google service the app talks to:
//   - oauth2.googleapis.com/token     (PKCE code exchange + refresh_token grant)
//   - oauth2.googleapis.com/revoke    (token revocation on reconnect)
//   - www.googleapis.com/calendar/v3  (calendar list/create, event create/delete)
//
// This is the seam for testing the Google Calendar connection end to end.
// Two consumers share this core:
//   - the vitest suite (src/test/googleMock.ts — vi.stubGlobal wrapper), and
//   - the dev-server browser mock (src/lib/googleDevMock.ts), which lets you
//     exercise the full sync + error flows locally without real Google
//     credentials (?googleMock=invalid-session in the URL).
//
// This module must stay free of vitest imports so the browser can use it.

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

/** True for any URL the mock is responsible for (everything else passes through). */
export function isGoogleUrl(url: string): boolean {
  return (
    url.startsWith('https://oauth2.googleapis.com') ||
    url.startsWith('https://www.googleapis.com/calendar')
  )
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

export interface GoogleMockHandler extends GoogleMockHandle {
  /** The mock fetch function — install it over window.fetch / vi.stubGlobal. */
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<any>
  /** Swap the scenario options live (keeps the call history). */
  setOptions: (options: GoogleMockOptions) => void
}

/**
 * Build the mock fetch handler.
 *
 * - Google URLs are answered from the scenario options.
 * - Non-Google URLs are delegated to `passthrough` when given (browser use,
 *   where the real network must keep working); otherwise they throw (test
 *   use, where every fetch the app makes should be mocked).
 */
export function createGoogleMockHandler(
  options: GoogleMockOptions = {},
  passthrough?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): GoogleMockHandler {
  let { refresh = 'ok', exchange = 'ok', events = 'ok' } = options
  const calls: GoogleCall[] = []
  let counter = 1

  const handler = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    const method = (init.method || 'GET').toUpperCase()

    if (!isGoogleUrl(url)) {
      if (!passthrough) {
        throw new Error(`[googleMock] Unmocked non-Google fetch: ${method} ${url}`)
      }
      return passthrough(input, init)
    }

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
  }

  return {
    fetch: handler,
    calls,
    callsTo: (fragment) => calls.filter((c) => c.url.includes(fragment)),
    // Lets the dev console flip scenarios live without reinstalling.
    setOptions: (next: GoogleMockOptions) => {
      ({ refresh = 'ok', exchange = 'ok', events = 'ok' } = next)
    },
  }
}

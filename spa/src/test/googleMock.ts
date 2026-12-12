// Vitest-facing wrapper around the shared Google mock core (src/lib/googleMock.ts).
// The browser/dev-server variant lives in src/lib/googleDevMock.ts and shares
// the same scenario logic.
//
//   const google = installGoogleMock({ refresh: 'invalid-session' })
//   ...
//   vi.unstubAllGlobals()   // in afterEach
//
//   expect(google.callsTo('refresh_token')).toHaveLength(1)

import { vi } from 'vitest'
import { createGoogleMockHandler } from '../lib/googleMock'

export type { GoogleMockOptions, GoogleCall, GoogleMockHandle } from '../lib/googleMock'
export { isGoogleUrl, createGoogleMockHandler } from '../lib/googleMock'
import type { GoogleMockHandle, GoogleMockOptions } from '../lib/googleMock'

export function installGoogleMock(options: GoogleMockOptions = {}): GoogleMockHandle {
  const handler = createGoogleMockHandler(options)
  vi.stubGlobal('fetch', handler.fetch)
  return {
    calls: handler.calls,
    callsTo: handler.callsTo,
  }
}

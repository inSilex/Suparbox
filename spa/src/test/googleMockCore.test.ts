// Unit tests for the shared Google mock core (src/lib/googleMock.ts), which
// now serves both the vitest suite and the dev-server browser mock
// (src/lib/googleDevMock.ts). The end-to-end behavior is covered by
// googleSyncUi.test.tsx; these pin the pass-through contract the browser
// installer relies on.

import { describe, it, expect, vi } from 'vitest'
import { createGoogleMockHandler, isGoogleUrl } from '../lib/googleMock'

describe('googleMock core', () => {
  it('recognizes only Google API URLs', () => {
    expect(isGoogleUrl('https://oauth2.googleapis.com/token')).toBe(true)
    expect(isGoogleUrl('https://oauth2.googleapis.com/revoke?token=x')).toBe(true)
    expect(isGoogleUrl('https://www.googleapis.com/calendar/v3/calendars')).toBe(true)
    expect(isGoogleUrl('http://localhost:8787/api/lessons')).toBe(false)
    expect(isGoogleUrl('https://api.arbox.co.il/anything')).toBe(false)
  })

  it('answers refresh_token grants from the scenario options', async () => {
    const handler = createGoogleMockHandler({ refresh: 'invalid-session' })
    const res = await handler.fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: 'r' }),
    })
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toMatchObject({ error: 'invalid_grant' })
    expect(handler.callsTo('oauth2.googleapis.com/token')).toHaveLength(1)
  })

  it('delegates non-Google fetches to the passthrough (browser mode)', async () => {
    const passthrough = vi.fn(async () => ({ ok: true, status: 200 }) as any)
    const handler = createGoogleMockHandler({}, passthrough)
    await handler.fetch('http://localhost:8787/api/lessons')
    expect(passthrough).toHaveBeenCalledTimes(1)
    // …and Google URLs still go through the mock, not the passthrough
    await handler.fetch('https://oauth2.googleapis.com/revoke?token=x', { method: 'POST' })
    expect(passthrough).toHaveBeenCalledTimes(1)
    expect(handler.calls).toHaveLength(1)
  })

  it('throws on non-Google fetches without a passthrough (test mode)', async () => {
    const handler = createGoogleMockHandler()
    await expect(handler.fetch('http://localhost:8787/api/lessons')).rejects.toThrow(/Unmocked non-Google fetch/)
  })
})

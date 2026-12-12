// UI tests for how Google Calendar sync errors are surfaced.
//
// Reported bug: an invalid stored session (expired access + refresh tokens in
// IndexedDB) makes page load show the error in a dedicated blocking
// SyncErrorModal instead of the app-wide toast channel used for every other
// error. The app shell hooks are stubbed; useSync, syncStorage (fake-indexeddb)
// and the toast system are REAL — only the network is mocked (./googleMock),
// so these tests exercise the actual sync + error-surfacing code paths.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { App } from '../ui/App'
import { installGoogleMock, type GoogleMockHandle } from './googleMock'
import * as syncStorage from '../services/syncStorage'
import { STORE_NAME, TOKEN_STORE, AUTH_TOKEN_STORE, AUTO_SIGNUP_STORE, AUTO_SIGNUP_ATTEMPTS_STORE, SYNC_CONFIG_STORE, GOOGLE_REFRESH_TOKEN_KEY } from '../services/dbConfig'

vi.mock('../hooks/useAuth', async () => {
  const { FakeArbox } = await import('./fakeClient')
  const client = new FakeArbox([])
  return {
    useAuth: () => ({
      client,
      profile: { id: 7, full_name: 'Test User', first_name: 'Test', email: 'test@example.com', friend_connection: [] },
      startupError: null,
      booting: false,
      retrying: false,
      loadingProgress: 0,
      loadingStepLabel: '',
      memberships: [],
      membershipsError: null,
      selectedMembershipId: 1,
      setSelectedMembershipId: vi.fn(),
      locations: [],
      selectedLocationId: 0,
      setSelectedLocationId: vi.fn(),
      boxesId: 1,
      refreshShellData: vi.fn(),
      onLogout: vi.fn(),
    }),
  }
})

vi.mock('../hooks/useBookings', async () => {
  const { booked } = await import('./fixtures')
  const lesson = { ...booked(), past: 0 }
  return {
    useBookings: () => ({
      userClasses: [lesson],
      userClassesLoaded: true,
      syncedLessonIds: new Set<number>(),
      bookingBusy: {},
      setBookingBusy: vi.fn(),
      fetchUserClasses: vi.fn(async () => [lesson]),
      unsubscribeFromLesson: vi.fn(async () => {}),
      setSyncedLessonIds: vi.fn(),
    }),
  }
})

vi.mock('../hooks/useFeed', () => ({
  useFeed: () => ({
    feedMessages: [],
    seenIds: [],
    unreadCount: 0,
    onDismissNews: vi.fn(),
    fetchFeed: vi.fn(),
    scheduleInvitations: [],
    setScheduleInvitationsState: vi.fn(),
  }),
}))

vi.mock('../hooks/useInvitations', () => ({
  useInvitations: () => ({
    scheduleInvitations: [],
    setScheduleInvitations: vi.fn(),
    inviteBusy: false,
    markInviteBusy: vi.fn(),
    markInviteNotBusy: vi.fn(),
    setInvitations: vi.fn(),
    onAcceptInvite: vi.fn(),
    onJoinStandbyInvite: vi.fn(),
    onDismissInvite: vi.fn(),
  }),
}))

/**
 * Seed IndexedDB with a returning user's state: auto-sync on + stored Google
 * session. Keys mirror what the OAuth exchange actually writes: the access
 * token under the 'access_token' literal, the refresh token under
 * GOOGLE_REFRESH_TOKEN_KEY (the app mixes literals and constants here).
 */
async function seedStoredSession() {
  await syncStorage.saveGoogleToken('access_token', 'stale-access-token')
  await syncStorage.saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, 'stale-refresh-token')
  await syncStorage.saveGoogleTokenExpiry(Date.now() - 60_000) // already expired
  await syncStorage.saveCalendarId('primary-cal')
  await syncStorage.saveAutoSyncEnabled(true)
}

/** Clear all stores. (deleteDatabase would block: syncStorage leaks open
 * connections by design — it opens per operation and never closes.) */
async function resetDatabase() {
  const db = await syncStorage.getDb()
  const stores = [STORE_NAME, TOKEN_STORE, AUTH_TOKEN_STORE, AUTO_SIGNUP_STORE, AUTO_SIGNUP_ATTEMPTS_STORE, SYNC_CONFIG_STORE]
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite')
    for (const s of stores) tx.objectStore(s).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

describe('Google Calendar sync error surfacing', () => {
  let google: GoogleMockHandle

  beforeEach(async () => {
    await resetDatabase()
    // App subscribes to a BroadcastChannel on mount; jsdom lacks it.
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        addEventListener() {}
        removeEventListener() {}
        postMessage() {}
        close() {}
      }
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState({}, '', '/')
    sessionStorage.clear()
  })

  it('invalid stored session on page load surfaces an error toast, not a dedicated modal', async () => {
    google = installGoogleMock({ refresh: 'invalid-session', events: 'auth-error' })
    await seedStoredSession()

    render(<App />)

    // Auto-sync runs 500ms after bookings load: the refresh fails, the Calendar
    // API answers 401, and the retry refresh fails too => "access expired".
    await screen.findByText(/Google Calendar access expired/i, {}, { timeout: 8000 })

    // It must be the toast channel (app-wide error feedback), never the modal.
    const viewport = document.querySelector('[role="status"]')
    expect(viewport?.textContent).toMatch(/Google Calendar access expired/i)
    expect(screen.queryByText('Sync Failed')).not.toBeInTheDocument()

    // Sanity: the mock actually drove the real code paths.
    expect(
      google.callsTo('oauth2.googleapis.com/token').some((c) => c.body?.grant_type === 'refresh_token')
    ).toBe(true)
    expect(google.callsTo('/events').length).toBeGreaterThan(0)
  })

  it('failed OAuth code exchange (return from Google) surfaces an error toast, not a modal', async () => {
    google = installGoogleMock({ exchange: 'invalid-session' })
    window.history.replaceState({}, '', '/?code=fake-auth-code')
    sessionStorage.setItem('_google_code_verifier', 'fake-verifier')

    render(<App />)

    await screen.findByText(/Google authentication failed/i, {}, { timeout: 8000 })
    const viewport = document.querySelector('[role="status"]')
    expect(viewport?.textContent).toMatch(/Google authentication failed/i)
    expect(screen.queryByText('Sync Failed')).not.toBeInTheDocument()
  })
})
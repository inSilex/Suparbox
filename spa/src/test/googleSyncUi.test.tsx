// UI tests for how Google Calendar sync errors are surfaced.
//
// Reported bug: an invalid stored session (expired access + refresh tokens in
// IndexedDB) makes page load show the error in a dedicated blocking
// SyncErrorModal instead of the app-wide toast channel used for every other
// error. The app shell hooks are stubbed; useSync, syncStorage (fake-indexeddb)
// and the toast system are REAL — only the network is mocked (./googleMock),
// so these tests exercise the actual sync + error-surfacing code paths.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../ui/App'
import { installGoogleMock, type GoogleMockHandle } from './googleMock'
import * as syncStorage from '../services/syncStorage'
import { STORE_NAME, TOKEN_STORE, AUTH_TOKEN_STORE, AUTO_SIGNUP_STORE, AUTO_SIGNUP_ATTEMPTS_STORE, SYNC_CONFIG_STORE, GOOGLE_ACCESS_TOKEN_KEY, GOOGLE_REFRESH_TOKEN_KEY, TOKEN_EXPIRY_KEY } from '../services/dbConfig'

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
    dismissedNewsIds: [],
    freshNewsIds: [],
    freshInviteIds: [],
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

/** Seed IndexedDB with a returning user's state: auto-sync on + stored Google session. */
async function seedStoredSession() {
  await syncStorage.saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, 'stale-access-token')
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

  it('invalid stored session on page load surfaces an error toast, and Dismiss permanently clears the credentials', async () => {
    // 'server-error' refresh failure: the refresh token survives the error flow
    // (it is not provably dead), so only an explicit Dismiss can clear it.
    google = installGoogleMock({ refresh: 'server-error', events: 'auth-error' })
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

    // Settings (Bookings → Google Calendar Sync) explains the failure with
    // Reconnect / Dismiss options — the section auto-expands on error.
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Google Calendar sync failed/i)
    expect(await syncStorage.getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)).toBeDefined()

    // Dismiss is permanent: stored credentials are cleared, so the error
    // cannot come back on the next page load.
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(await syncStorage.getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)).toBeUndefined()
    expect(await syncStorage.getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)).toBeUndefined()
    expect(await syncStorage.getGoogleToken(TOKEN_EXPIRY_KEY)).toBeUndefined()
  })

  it('clears the refresh token automatically when Google rejects it with invalid_grant', async () => {
    google = installGoogleMock({ refresh: 'invalid-session', events: 'auth-error' })
    await seedStoredSession()

    render(<App />)
    await screen.findByText(/Google Calendar access expired/i, {}, { timeout: 8000 })

    // invalid_grant means the refresh token is dead — keeping it would only
    // reproduce the same failure on every load, so the expired path removes it.
    expect(await syncStorage.getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)).toBeUndefined()
    expect(await syncStorage.getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)).toBeUndefined()
  })

  it('migrates legacy bare-literal token keys on load', async () => {
    google = installGoogleMock() // healthy Google
    // State written by older builds, before the keys were unified.
    await syncStorage.saveGoogleToken('access_token', 'legacy-access')
    await syncStorage.saveGoogleToken('refresh_token', 'legacy-refresh')
    await syncStorage.saveGoogleTokenExpiry(Date.now() - 60_000)
    await syncStorage.saveCalendarId('primary-cal')
    await syncStorage.saveAutoSyncEnabled(true)

    render(<App />)

    await waitFor(async () => {
      expect(await syncStorage.getGoogleToken('access_token')).toBeUndefined()
      expect(await syncStorage.getGoogleToken('refresh_token')).toBeUndefined()
    })
    expect(await syncStorage.getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)).toBeDefined()
    expect(await syncStorage.getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)).toBeDefined()
    // The migrated session works: sync runs and no error surfaces.
    await waitFor(() => expect(google.callsTo('/events').length).toBeGreaterThan(0))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/Google Calendar access expired/i)).not.toBeInTheDocument()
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

  it('clears a dead session and surfaces the error on load, with no sync attempt', async () => {
    // invalid_grant from the LOAD-time refresh: the session is dead, so the
    // credentials must be cleared and the error surfaced without waiting for
    // a sync attempt (auto-sync is off here — stores were cleared).
    google = installGoogleMock({ refresh: 'invalid-session' })
    await syncStorage.saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, 'stale-access')
    await syncStorage.saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, 'dead-refresh')
    await syncStorage.saveGoogleTokenExpiry(Date.now() - 60_000)
    await syncStorage.saveCalendarId('primary-cal')

    render(<App />)

    await screen.findByText(/Google Calendar access expired/i, {}, { timeout: 8000 })
    expect(await syncStorage.getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)).toBeUndefined()
    expect(await syncStorage.getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)).toBeUndefined()
    expect(await syncStorage.getGoogleToken(TOKEN_EXPIRY_KEY)).toBeUndefined()
    // The error surfaced from the load path alone — no Calendar API traffic.
    expect(google.callsTo('/events')).toHaveLength(0)
  })

  it('persists the dead-session error across reloads until explicitly dismissed', async () => {
    // Clearing the dead credentials is not user acknowledgement: the error
    // must survive reloads until the user clicks Dismiss (or reconnects).
    google = installGoogleMock({ refresh: 'invalid-session' })
    await syncStorage.saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, 'stale-access')
    await syncStorage.saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, 'dead-refresh')
    await syncStorage.saveGoogleTokenExpiry(Date.now() - 60_000)

    // First load: the dead session is invalidated and the error surfaces.
    let view = render(<App />)
    await screen.findByText(/Google Calendar access expired/i, {}, { timeout: 8000 })
    view.unmount()

    // Second load: credentials are gone, but the error must still be there.
    view = render(<App />)
    await screen.findByText(/Google Calendar access expired/i, {}, { timeout: 8000 })

    // Explicit dismissal clears it for good.
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    view.unmount()

    view = render(<App />)
    await waitFor(() => {
      expect(screen.queryByText(/Google Calendar access expired/i)).not.toBeInTheDocument()
    }, { timeout: 8000 })
  })

  it('clicking the expired-session error toast navigates to the Connections tab', async () => {
    google = installGoogleMock({ refresh: 'invalid-session' })
    await syncStorage.saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, 'stale-access')
    await syncStorage.saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, 'dead-refresh')
    await syncStorage.saveGoogleTokenExpiry(Date.now() - 60_000)

    render(<App />)
    const toast = await screen.findByRole('button', { name: /Google Calendar access expired/i }, { timeout: 8000 })
    await userEvent.click(toast)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Connections' })).toHaveAttribute('aria-current', 'page')
    })
  })

  it('successful OAuth return (connect complete) shows a success toast', async () => {
    google = installGoogleMock() // healthy Google
    window.history.replaceState({}, '', '/?code=fake-auth-code')
    sessionStorage.setItem('_google_code_verifier', 'fake-verifier')

    render(<App />)

    // The toast fires once the token AND the calendar round-trip succeeded.
    await screen.findByText(/Google Calendar connected/i, {}, { timeout: 8000 })
    const viewport = document.querySelector('[role="status"]')
    expect(viewport?.textContent).toMatch(/Google Calendar connected/i)

    // The user is brought to the Connections tab with the Google Calendar
    // card expanded, so the Connected state and controls are visible.
    expect(screen.getByRole('button', { name: 'Connections' })).toHaveAttribute('aria-current', 'page')
    // Auto-sync now defaults to ON: the launch-sync checkbox is checked, and
    // the redundant manual "Sync now" button is hidden (it returns when the
    // user turns auto-sync off).
    expect(await screen.findByLabelText(/Sync on launch/i)).toBeChecked()
    expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument()
  })

  it('disconnecting Google shows a success toast', async () => {
    google = installGoogleMock()
    // A healthy stored session so the section renders the connected controls.
    await syncStorage.saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, 'fresh-access')
    await syncStorage.saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, 'fresh-refresh')
    await syncStorage.saveGoogleTokenExpiry(Date.now() + 3600_000)
    await syncStorage.saveCalendarId('primary-cal')

    render(<App />)

    // The sync section is collapsed by default — expand to reach Disconnect.
    await userEvent.click(screen.getByTitle('Show details'))
    // The connected controls only appear once the stored session has loaded;
    // wait for them instead of assuming load timing (racy otherwise).
    const disconnectBtn = await screen.findByRole('button', { name: 'Disconnect Google Calendar' }, { timeout: 8000 })
    await userEvent.click(disconnectBtn)

    await screen.findByText(/Google Calendar disconnected/i, {}, { timeout: 8000 })
  })
})
import { useState, useCallback, useEffect } from 'react'
import type { ArboxLesson } from '../api/types'
import { ARBOX_CALENDAR_NAME, GoogleCalendarClient } from '../api/googleCalendar'
import { reconcileCalendar } from '../services/calendarSyncService'
import { getGoogleToken, saveGoogleToken, deleteGoogleToken, getCalendarId, saveCalendarId, getMapping, markLessonUnsynced, unmarkLessonUnsynced, getAutoSyncEnabled, saveAutoSyncEnabled, getGoogleTokenExpiry, saveGoogleTokenExpiry, deleteGoogleTokenExpiry, getGoogleSyncError, saveGoogleSyncError, deleteGoogleSyncError } from '../services/syncStorage'
import { createCalendarEvent, saveLessonMapping, deleteLessonMapping, deleteCalendarEventSilent } from '../services/calendarSyncUtils'
import { GOOGLE_ACCESS_TOKEN_KEY, GOOGLE_REFRESH_TOKEN_KEY, CALENDAR_ID_KEY } from '../services/dbConfig'
import { generateCodeVerifier as genCodeVerifier, generateCodeChallenge as genCodeChallenge, exchangeCodeForToken as exchCodeForToken, refreshAccessToken as doRefreshToken, isTokenFresh, buildAuthUrl } from '../lib/googleAuth'

function generateCodeVerifier(): string { return genCodeVerifier() }
function generateCodeChallenge(verifier: string): Promise<string> { return genCodeChallenge(verifier) }

// Shown (and persisted) when a stored Google session is provably dead
// (invalid_grant). The user must explicitly reconnect or dismiss it.
const SESSION_EXPIRED_ERROR = 'Google Calendar access expired. Please reconnect.'

// True when real Google OAuth credentials were compiled into the bundle.
// Without them the connect / refresh flows cannot work at all, so the UI
// hides the connect affordances instead of surfacing a config error as a
// toast (a missing env var is a deployment issue, not user feedback).
export function isGoogleConfigured(): boolean {
  try {
    return Boolean(atob(__GOOGLE_CLIENT_ID__)) && Boolean(atob(__GOOGLE_CLIENT_SECRET__))
  } catch {
    return false
  }
}

export function useSync() {
  const [googleToken, setGoogleToken] = useState<string | null>(null)
  const [arboxCalendarId, setArboxCalendarId] = useState<string | null>(null)
  // Auto-sync defaults to ON; only an explicit user opt-out (stored '0') disables it.
  const [syncOnLaunch, setSyncOnLaunch] = useState<boolean>(true)
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'error' | 'connected'>('idle')
  const [oauthError, setOauthError] = useState<string | null>(null)
  const [oauthSuccess, setOauthSuccess] = useState<string | null>(null)
  const [tokenExpiry, setTokenExpiry] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        // One-time migration: older builds stored the Google tokens under bare
        // 'access_token' / 'refresh_token' keys. Move them to the dbConfig
        // constants so every code path reads and writes the same keys.
        const legacyAccess = await getGoogleToken('access_token')
        if (legacyAccess && !(await getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY))) {
          await saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, legacyAccess)
          await deleteGoogleToken('access_token')
        }
        const legacyRefresh = await getGoogleToken('refresh_token')
        if (legacyRefresh && !(await getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY))) {
          await saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, legacyRefresh)
          await deleteGoogleToken('refresh_token')
        }

        const token = await getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
        if (token && !cancelled) setGoogleToken(token)
        const calId = await getCalendarId()
        if (calId && !cancelled) setArboxCalendarId(calId)

        let enabled = true
        try {
          enabled = await getAutoSyncEnabled()
        } catch (e) {
          console.warn('[sync] Failed to load auto-sync setting:', e)
        }

        let expiry: number | undefined
        try {
          expiry = await getGoogleTokenExpiry()
        } catch (e) {
          console.warn('[sync] Failed to load token expiry:', e)
        }
        if (expiry && !cancelled) setTokenExpiry(expiry)

        console.log('[sync] loaded from IndexedDB: token:', !!token, 'calendarId:', calId, 'autoSyncOnLaunch:', enabled, 'tokenExpiry:', expiry)
        if (!cancelled) setSyncOnLaunch(enabled)

        // If access token exists but is not fresh, try to refresh it
        let sessionRestored = false
        if (token && !isTokenFresh(expiry) && !cancelled) {
          const refreshToken = await getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
          if (refreshToken) {
            console.log('[sync] access token found but not fresh, attempting refresh...')
            try {
              const newToken = await refreshGoogleToken()
              saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, newToken)
              setGoogleToken(newToken)
              sessionRestored = true
              console.log('[sync] refreshed existing access token on load')
            } catch (e: any) {
              await handleLoadRefreshFailure(e)
            }
          }
        }

        // If no access_token but refresh_token exists, try to restore immediately
        if (!token && !cancelled) {
          const refreshToken = await getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
          if (refreshToken) {
            console.log('[sync] no access token on load, attempting refresh...')
            try {
              const newToken = await refreshGoogleToken()
              saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, newToken)
              setGoogleToken(newToken)
              sessionRestored = true
              console.log('[sync] restored access token from refresh_token')
            } catch (e: any) {
              await handleLoadRefreshFailure(e)
            }
          }
        }

        // Restore a persisted session error (e.g. a session invalidated on an
        // earlier load) so it survives reloads until the user explicitly
        // reconnects or dismisses it. A healthy session supersedes it.
        const sessionHealthy = sessionRestored || !!(token && isTokenFresh(expiry))
        if (!sessionHealthy && !cancelled) {
          const persistedError = await getGoogleSyncError()
          if (persistedError) {
            console.log('[sync] restoring persisted Google session error')
            setSyncStatus('error')
            setOauthError(persistedError)
          }
        }
      } catch (e) {
        console.warn('[sync] Failed to load sync state:', e)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  // Handle OAuth code returned to URL and clean up address bar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    
    if (code) {
      const storedVerifier = sessionStorage.getItem('_google_code_verifier')
      if (!storedVerifier) return
      
      // Clean up the address bar immediately
      window.history.replaceState({}, '', '/')
      
      exchangeCodeForToken(code, storedVerifier).then(async token => {
        saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, token)
        setGoogleToken(token)
        
        try {
          const googleClient = new GoogleCalendarClient(token)
          let calendars: any[] = []
          
          try {
            calendars = await googleClient.listCalendars()
            const existing = calendars.find((c: any) => c.summary === ARBOX_CALENDAR_NAME || (c.description && c.description.includes(ARBOX_CALENDAR_NAME)))
            
            if (existing?.id) {
              await saveCalendarId(existing.id)
              setArboxCalendarId(existing.id)
            } else {
              const newCal = await googleClient.createCalendar(ARBOX_CALENDAR_NAME)
              await saveCalendarId(newCal.id || '')
              setArboxCalendarId(newCal.id || null)
            }
            // Only reached when the calendar round-trip succeeded — the
            // connection is fully established (token + calendar id stored).
            // A fresh connection supersedes any persisted session error.
            await deleteGoogleSyncError()
            setOauthSuccess('Google Calendar connected')
          } catch (e: any) {
            const detail = e?.response?.error?.message || e.message || 'Could not access your Google Calendar'
            setOauthError(`Google Calendar communication failed: ${detail}. Please make sure you have granted calendar access in your Google account settings.`)
          }
        } catch (err: any) {
          console.error('[OAuth] Token exchange failed:', err)
          setSyncStatus('error')
          const detail = err?.response?.error?.message || err.message || 'Failed to authenticate with Google'
          setOauthError(`Google authentication failed: ${detail}. Please try again.`)
        } finally {
          sessionStorage.removeItem('_google_code_verifier')
        }
      }).catch(err => {
        console.error('[OAuth] Unhandled error:', err)
        setSyncStatus('error')
        const detail = err?.response?.error?.message || err.message || 'Failed to authenticate with Google'
        setOauthError(`Google authentication failed: ${detail}. Please try again.`)
      })
    }
  }, [])

  async function exchangeCodeForToken(code: string, verifier: string): Promise<string> {
    const clientId = atob(__GOOGLE_CLIENT_ID__)
    if (!clientId) throw new Error('VITE_GOOGLE_CLIENT_ID not set')

    const clientSecret = atob(__GOOGLE_CLIENT_SECRET__)
    if (!clientSecret) throw new Error('VITE_GOOGLE_CLIENT_SECRET not set')

    const tokens = await exchCodeForToken(code, verifier, clientId, clientSecret)
    
    if (tokens.refreshToken) {
      saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, tokens.refreshToken)
    }
    await saveGoogleTokenExpiry(tokens.expiry!)
    
    return tokens.accessToken
  }

  /**
   * The load-time token refresh failed. invalid_grant means the stored
   * session is dead: clear the credentials (otherwise every future load
   * silently keeps working with a corpse) and surface the error the same
   * way the sync path does (toast + Connections alert). Transient failures
   * keep the session and stay quiet — the next sync attempt retries and
   * reports if it keeps failing.
   */
  async function handleLoadRefreshFailure(e: any): Promise<void> {
    if (e?.code === 'invalid_grant') {
      console.warn('[sync] stored Google session is dead (invalid_grant) — clearing it on load')
      await deleteGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
      await deleteGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
      await deleteGoogleTokenExpiry()
      // Persist the error: clearing the dead credentials must not make the
      // error disappear — it stays until the user reconnects or dismisses it.
      await saveGoogleSyncError(SESSION_EXPIRED_ERROR)
      setGoogleToken(null)
      setTokenExpiry(null)
      setSyncStatus('error')
      setOauthError(SESSION_EXPIRED_ERROR)
    } else {
      console.warn('[sync] failed to refresh access token on load:', e?.message || String(e))
    }
  }

  async function refreshGoogleToken(): Promise<string> {
    const refreshToken = await getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
    if (!refreshToken) throw new Error('No refresh token available')

    const clientId = atob(__GOOGLE_CLIENT_ID__)
    if (!clientId) throw new Error('VITE_GOOGLE_CLIENT_ID not set')

    const clientSecret = atob(__GOOGLE_CLIENT_SECRET__)
    if (!clientSecret) throw new Error('VITE_GOOGLE_CLIENT_SECRET not set')

    const tokens = await doRefreshToken(refreshToken, clientId, clientSecret)

    if (tokens.refreshToken) {
      saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, tokens.refreshToken)
    }
    await saveGoogleTokenExpiry(tokens.expiry!)
    setTokenExpiry(tokens.expiry!)

    return tokens.accessToken
  }

  const toggleSyncOnLaunch = useCallback(() => {
    setSyncOnLaunch(prev => {
      const newValue = !prev
      saveAutoSyncEnabled(newValue)
      return newValue
    })
  }, [])

  const connectGoogle = useCallback(async () => {
    const clientId = atob(__GOOGLE_CLIENT_ID__)
    if (!clientId) throw new Error('VITE_GOOGLE_CLIENT_ID not set')

    try {
      // Revoke existing access so Google issues fresh credentials with a new refresh_token
      const existingToken = await getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
      if (existingToken) {
        try {
          await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(existingToken)}`, { method: 'POST' })
        } catch (e) {
          console.warn('[sync] Failed to revoke existing token:', e)
        }
        await deleteGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
        await deleteGoogleTokenExpiry()
        setGoogleToken(null)
        setTokenExpiry(null)
      }

      const codeVerifier = generateCodeVerifier()
      sessionStorage.setItem('_google_code_verifier', codeVerifier)

      const codeChallenge = await generateCodeChallenge(codeVerifier)

      const authUrl = buildAuthUrl(clientId, codeChallenge)
      // Dev-only hook (src/lib/googleDevMock.ts): lets the local Google mock
      // simulate the consent screen by bouncing back with a fake auth code.
      const devMock = (window as any).__suparboxGoogleDevMock
      window.location.href = devMock?.rewriteAuthUrl?.(authUrl) ?? authUrl
    } catch (e: any) {
      setSyncStatus('error')
      setOauthError(`Google authentication failed: ${e?.message || 'Unknown error'}`)
    }
  }, [])

  const createCalendar = useCallback(async (googleClient: GoogleCalendarClient): Promise<string> => {
    const cal = await googleClient.createCalendar(ARBOX_CALENDAR_NAME)
    await saveCalendarId(cal.id || '')
    setArboxCalendarId(cal.id || null)
    return cal.id!
  }, [])

  const syncNow = useCallback(async (lessons: ArboxLesson[], forceSyncIds?: Set<number>) => {
    console.log('[sync] syncNow called:', { hasToken: !!googleToken, hasCalendarId: !!arboxCalendarId, lessonCount: lessons.length })

    let currentToken = googleToken

    if (!currentToken) {
      const refreshToken = await getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
      if (refreshToken) {
        console.log('[sync] no access token but refresh token exists, attempting refresh...')
        try {
          const newToken = await refreshGoogleToken()
          saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, newToken)
          setGoogleToken(newToken)
          currentToken = newToken
          console.log('[sync] token refreshed successfully')
        } catch (e: any) {
          console.error('[sync] token refresh failed:', e)
          throw new Error('Google Calendar access expired. Please reconnect to sync your lessons.')
        }
      } else {
        throw new Error('Not connected')
      }
    }

    const fresh = isTokenFresh(tokenExpiry ?? undefined)
    console.log('[sync] token freshness:', fresh, 'expiry:', tokenExpiry)

    try {
      setSyncStatus('syncing')
      setSyncBusy(true)

      if (!fresh) {
        try {
          const newToken = await refreshGoogleToken()
          saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, newToken)
          currentToken = newToken
          console.log('[sync] token refreshed successfully')
        } catch (e: any) {
          console.warn('[sync] token refresh failed, will try with existing token:', e?.message || String(e))
        }
      }

      let calendarId = arboxCalendarId
      if (!calendarId) {
        const googleClient = new GoogleCalendarClient(currentToken)
        calendarId = await createCalendar(googleClient)
        console.log('[sync] created calendar:', calendarId)
      }

      console.log('[sync] syncNow lessons:', lessons.map(l => ({ id: l.id, date: l.date, time: l.time, past: l.past })))
      const result = await reconcileCalendar(lessons, currentToken, calendarId, forceSyncIds)
      setSyncStatus('connected')
      return result
    } catch (e: any) {
      console.error('[sync] syncNow error:', e)
      const isAuthError = e?.response?.error?.code === 401 || e?.response?.error?.errors?.[0]?.reason === 'authError' || e?.code === 401 || e?.message?.includes('401')
      if (isAuthError) {
        console.log('[sync] auth error detected, attempting token refresh...')
        try {
          const newToken = await refreshGoogleToken()
          saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, newToken)
          setGoogleToken(newToken)
          currentToken = newToken

          let retryCalendarId = arboxCalendarId
          if (!retryCalendarId) {
            const googleClient = new GoogleCalendarClient(currentToken)
            retryCalendarId = await createCalendar(googleClient)
          }

          const result = await reconcileCalendar(lessons, currentToken, retryCalendarId, forceSyncIds)
          setSyncStatus('connected')
          return result
        } catch (refreshErr: any) {
          console.error('[sync] token refresh also failed:', refreshErr)
          await deleteGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
          await deleteGoogleTokenExpiry()
          if (refreshErr?.code === 'invalid_grant') {
            // Google says the refresh token itself is dead — keeping it would
            // only produce the same failure on every future load. Persist the
            // error so it survives reloads until reconnect/dismiss.
            await deleteGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
            await saveGoogleSyncError(SESSION_EXPIRED_ERROR)
          }
          setGoogleToken(null)
          setTokenExpiry(null)
          setSyncStatus('error')
          throw new Error('Google Calendar access expired. Please reconnect to sync your lessons.')
        }
      }
      setSyncStatus('error')
      throw e
    } finally {
      setSyncBusy(false)
    }
  }, [googleToken, arboxCalendarId, createCalendar, tokenExpiry])

  /**
   * Permanently dismiss a failed/expired Google session: clear all stored
   * credentials and reset to a clean disconnected state, so the error cannot
   * come back on the next page load. Dismissing the toast is not enough —
   * this is the explicit user choice (Bookings → Google Calendar Sync).
   */
  const dismissSyncError = useCallback(async () => {
    await deleteGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
    await deleteGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
    await deleteGoogleTokenExpiry()
    // Explicit user acknowledgement — the persisted error must not come back.
    await deleteGoogleSyncError()
    setGoogleToken(null)
    setTokenExpiry(null)
    setOauthError(null)
    setSyncStatus('idle')
  }, [])

  const disconnectGoogle = useCallback(async () => {
    await deleteGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
    await deleteGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
    await deleteGoogleTokenExpiry()
    // Disconnecting is an explicit choice — drop any persisted session error.
    await deleteGoogleSyncError()
    setGoogleToken(null)
    setArboxCalendarId(null)
    setTokenExpiry(null)
    setOauthError(null)
    setSyncStatus('idle')
  }, [])

  const unsyncLesson = useCallback(async (lessonId: number) => {
    if (!googleToken || !arboxCalendarId) throw new Error('Not connected')
    const eventId = await getMapping(lessonId)
    try {
      if (eventId) {
        await deleteCalendarEventSilent(googleToken, arboxCalendarId, eventId)
      }
    } catch (e: any) {
      console.warn('[sync] Failed to delete Google event:', e)
    }
    await deleteLessonMapping(lessonId)
    await markLessonUnsynced(lessonId)
  }, [googleToken, arboxCalendarId])

  const syncLesson = useCallback(async (lesson: ArboxLesson): Promise<Set<number>> => {
    if (!googleToken) throw new Error('Not connected to Google Calendar')

    try {
      await unmarkLessonUnsynced(lesson.id)

      let calendarId = arboxCalendarId
      if (!calendarId) {
        const googleClient = new GoogleCalendarClient(googleToken)
        calendarId = await createCalendar(googleClient)
      }

      try {
        const eventId = await createCalendarEvent(googleToken, calendarId, lesson as any)
        await saveLessonMapping(lesson.id, eventId)
        setSyncStatus('connected')
        return new Set([lesson.id])
      } catch (e: any) {
        const isAuthError = e?.response?.error?.code === 401 || e?.response?.error?.errors?.[0]?.reason === 'authError' || e?.code === 401 || e?.message?.includes('401')
        if (isAuthError) {
          try {
            const newToken = await refreshGoogleToken()
            saveGoogleToken(GOOGLE_ACCESS_TOKEN_KEY, newToken)
            const retryEvent = await createCalendarEvent(newToken, calendarId, lesson as any)
            await saveLessonMapping(lesson.id, retryEvent)
            setSyncStatus('connected')
            return new Set([lesson.id])
          } catch (refreshErr: any) {
            console.warn('[sync] refresh failed for syncLesson:', refreshErr?.message || String(refreshErr))
            await deleteGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
            await deleteGoogleTokenExpiry()
            setGoogleToken(null)
            setTokenExpiry(null)
            setSyncStatus('error')
            throw new Error('Google Calendar access expired. Please reconnect to sync your lessons.')
          }
        }

        const isNotFound = e?.response?.error?.errors?.[0]?.reason === 'notFound' || e?.code === 404
        if (isNotFound) {
          await deleteGoogleToken(CALENDAR_ID_KEY)
          setArboxCalendarId(null)
          const freshClient = new GoogleCalendarClient(googleToken)
          calendarId = await createCalendar(freshClient)
          const retryEvent = await createCalendarEvent(googleToken, calendarId, lesson as any)
          await saveLessonMapping(lesson.id, retryEvent)
          setArboxCalendarId(calendarId)
          setSyncStatus('connected')
          return new Set([lesson.id])
        }
        setSyncStatus('error')
        throw e
      }
    } finally {
      setSyncBusy(false)
    }
    return new Set()
  }, [googleToken, arboxCalendarId, createCalendar])

  return {
    googleToken,
    googleConfigured: isGoogleConfigured(),
    arboxCalendarId,
    syncOnLaunch,
    tokenExpiry,
    toggleSyncOnLaunch,
    syncBusy,
    syncStatus,
    oauthError,
    oauthSuccess,
    connectGoogle,
    createCalendar,
    syncNow,
    refreshGoogleToken,
    disconnectGoogle,
    dismissSyncError,
    unsyncLesson,
    syncLesson,
  }
}

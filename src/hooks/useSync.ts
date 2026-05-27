import { useState, useCallback, useEffect } from 'react'
import type { ArboxLesson } from '../api/arbox'
import { ARBOX_CALENDAR_NAME, GoogleCalendarClient } from '../api/googleCalendar'
import { reconcileCalendar } from '../services/calendarSyncService'
import { getGoogleToken, saveGoogleToken, deleteGoogleToken, getCalendarId, saveCalendarId, getMapping, markLessonUnsynced, unmarkLessonUnsynced, getAutoSyncEnabled, saveAutoSyncEnabled, getGoogleTokenExpiry, saveGoogleTokenExpiry, isGoogleTokenFresh, deleteGoogleTokenExpiry } from '../services/syncStorage'
import { createCalendarEvent, saveLessonMapping, deleteLessonMapping, deleteCalendarEventSilent } from '../services/calendarSyncUtils'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const REDIRECT_PATH = ''

function generateCodeVerifier(): string {
  const array = new Uint32Array(56 / 2)
  window.crypto.getRandomValues(array)
  return Array.from(array, dec => ('0' + dec.toString(16)).slice(-2)).join('')
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(verifier)
  const digest = await window.crypto.subtle.digest('SHA-256', data)
  return btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(digest))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export function useSync() {
  const [googleToken, setGoogleToken] = useState<string | null>(null)
  const [arboxCalendarId, setArboxCalendarId] = useState<string | null>(null)
  const [syncOnLaunch, setSyncOnLaunch] = useState<boolean>(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'error' | 'connected'>('idle')
  const [oauthError, setOauthError] = useState<string | null>(null)
  const [tokenExpiry, setTokenExpiry] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const token = await getGoogleToken('access_token')
        if (token && !cancelled) setGoogleToken(token)
        const calId = await getCalendarId()
        if (calId && !cancelled) setArboxCalendarId(calId)

        let enabled = false
        try {
          enabled = await getAutoSyncEnabled()
        } catch {}

        let expiry: number | undefined
        try {
          expiry = await getGoogleTokenExpiry()
        } catch {}
        if (expiry && !cancelled) setTokenExpiry(expiry)

        console.log('[sync] loaded from IndexedDB: token:', !!token, 'calendarId:', calId, 'autoSyncOnLaunch:', enabled, 'tokenExpiry:', expiry)
        if (!cancelled) setSyncOnLaunch(enabled)

        // If no access_token but refresh_token exists, try to restore immediately
        if (!token && !cancelled) {
          const refreshToken = await getGoogleToken('refresh_token')
          if (refreshToken) {
            console.log('[sync] no access token on load, attempting refresh...')
            try {
              const newToken = await refreshGoogleToken()
              saveGoogleToken('access_token', newToken)
              setGoogleToken(newToken)
              console.log('[sync] restored access token from refresh_token')
            } catch (e: any) {
              console.warn('[sync] failed to restore access token:', e?.message || String(e))
            }
          }
        }
      } catch {}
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
        saveGoogleToken('access_token', token)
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

    const redirectUri = window.location.origin + REDIRECT_PATH
    
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
        code_verifier: verifier,
      }),
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err?.error_description || 'Token exchange failed')
    }

    const data = await res.json() as { access_token: string; refresh_token?: string; expires_in?: number }
    
    if (data.refresh_token) {
      saveGoogleToken('refresh_token', data.refresh_token)
    }

    const expiryTime = Date.now() + (data.expires_in ?? 3600) * 1000
    await saveGoogleTokenExpiry(expiryTime)
    
    return data.access_token
  }

  async function refreshGoogleToken(): Promise<string> {
    const refreshToken = await getGoogleToken('refresh_token')
    if (!refreshToken) throw new Error('No refresh token available')

    const clientId = atob(__GOOGLE_CLIENT_ID__)
    if (!clientId) throw new Error('VITE_GOOGLE_CLIENT_ID not set')

    const clientSecret = atob(__GOOGLE_CLIENT_SECRET__)
    if (!clientSecret) throw new Error('VITE_GOOGLE_CLIENT_SECRET not set')

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err?.error_description || 'Token refresh failed')
    }

    const data = await res.json() as { access_token: string; expires_in?: number; refresh_token?: string }

    if (data.refresh_token) {
      saveGoogleToken('refresh_token', data.refresh_token)
    }

    const expiryTime = Date.now() + (data.expires_in ?? 3600) * 1000
    await saveGoogleTokenExpiry(expiryTime)

    return data.access_token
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
      const existingToken = await getGoogleToken('access_token')
      if (existingToken) {
        try {
          await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(existingToken)}`, { method: 'POST' })
        } catch {}
        await deleteGoogleToken('access_token')
        await deleteGoogleTokenExpiry()
        setGoogleToken(null)
        setTokenExpiry(null)
      }

      const codeVerifier = generateCodeVerifier()
      sessionStorage.setItem('_google_code_verifier', codeVerifier)

      const codeChallenge = await generateCodeChallenge(codeVerifier)

      const redirectUri = window.location.origin + REDIRECT_PATH

      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.app.created',
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
      })

      window.location.href = `${GOOGLE_AUTH_URL}?${params}`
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
      const refreshToken = await getGoogleToken('refresh_token')
      if (refreshToken) {
        console.log('[sync] no access token but refresh token exists, attempting refresh...')
        try {
          const newToken = await refreshGoogleToken()
          saveGoogleToken('access_token', newToken)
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

    const fresh = isGoogleTokenFresh(tokenExpiry ?? undefined)
    console.log('[sync] token freshness:', fresh, 'expiry:', tokenExpiry)

    try {
      setSyncStatus('syncing')
      setSyncBusy(true)

      if (!fresh) {
        try {
          const newToken = await refreshGoogleToken()
          saveGoogleToken('access_token', newToken)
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
      const syncedIds = await reconcileCalendar(lessons, currentToken, calendarId, forceSyncIds)
      setSyncStatus('connected')
      return syncedIds
    } catch (e: any) {
      console.error('[sync] syncNow error:', e)
      const isAuthError = e?.response?.error?.code === 401 || e?.response?.error?.errors?.[0]?.reason === 'authError' || e?.code === 401 || e?.message?.includes('401')
      if (isAuthError) {
        console.log('[sync] auth error detected, attempting token refresh...')
        try {
          const newToken = await refreshGoogleToken()
          saveGoogleToken('access_token', newToken)
          setGoogleToken(newToken)
          currentToken = newToken

          let retryCalendarId = arboxCalendarId
          if (!retryCalendarId) {
            const googleClient = new GoogleCalendarClient(currentToken)
            retryCalendarId = await createCalendar(googleClient)
          }

          const syncedIds = await reconcileCalendar(lessons, currentToken, retryCalendarId, forceSyncIds)
          setSyncStatus('connected')
          return syncedIds
        } catch (refreshErr: any) {
          console.error('[sync] token refresh also failed:', refreshErr)
          await deleteGoogleToken('access_token')
          await deleteGoogleTokenExpiry()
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

  const disconnectGoogle = useCallback(async () => {
    await deleteGoogleToken('access_token')
    await deleteGoogleToken('refresh_token')
    await deleteGoogleTokenExpiry()
    setGoogleToken(null)
    setArboxCalendarId(null)
    setTokenExpiry(null)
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
            saveGoogleToken('access_token', newToken)
            const retryEvent = await createCalendarEvent(newToken, calendarId, lesson as any)
            await saveLessonMapping(lesson.id, retryEvent)
            setSyncStatus('connected')
            return new Set([lesson.id])
          } catch (refreshErr: any) {
            console.warn('[sync] refresh failed for syncLesson:', refreshErr?.message || String(refreshErr))
            await deleteGoogleToken('access_token')
            await deleteGoogleTokenExpiry()
            setGoogleToken(null)
            setTokenExpiry(null)
            setSyncStatus('error')
            throw new Error('Google Calendar access expired. Please reconnect to sync your lessons.')
          }
        }

        const isNotFound = e?.response?.error?.errors?.[0]?.reason === 'notFound' || e?.code === 404
        if (isNotFound) {
          await deleteGoogleToken('arbox_calendar_id')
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
    arboxCalendarId,
    syncOnLaunch,
    tokenExpiry,
    toggleSyncOnLaunch,
    syncBusy,
    syncStatus,
    oauthError,
    connectGoogle,
    createCalendar,
    syncNow,
    refreshGoogleToken,
    disconnectGoogle,
    unsyncLesson,
    syncLesson,
  }
}

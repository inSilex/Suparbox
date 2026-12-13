// Service Worker - handles push events with lesson signup data
// Compile separately (target ES2017 or lower, no module bundler)

/// <reference lib="WebWorker" />

import {
  DB_NAME,
  DB_VERSION,
  AUTH_TOKEN_STORE,
  AUTO_SIGNUP_STORE,
  AUTO_SIGNUP_ATTEMPTS_STORE,
  SYNC_CONFIG_STORE,
  AUTH_TOKEN_KEY,
  GOOGLE_REFRESH_TOKEN_KEY,
  GOOGLE_ACCESS_TOKEN_KEY,
  CALENDAR_ID_KEY,
  TOKEN_STORE
} from './services/dbConfig'
import type { ArboxTokens as AuthToken, ArboxLesson as AutoSignupLesson, ArboxApiError } from './api/types'
import { refreshAccessToken, isTokenFresh } from './lib/tokenRefresh'
import { saveGoogleToken, saveGoogleTokenExpiry } from './services/syncStorage'

// Mirror api/arbox.ts: the app reads VITE_ARBOX_BASE_URL, and the service
// worker must too — otherwise local testing (or any non-production deploy)
// would auto-sign users up against the real Arbox API while the UI talks to
// a mock. Falls back to production when unset.
const API_BASE = (() => {
  const raw = (import.meta.env.VITE_ARBOX_BASE_URL ?? '').trim()
  if (!raw) return 'https://apiappv2.arboxapp.com'
  return raw.endsWith('/') ? raw.slice(0, -1) : raw
})()

interface AutoSignupAttempt {
  lesson_id: number
  lesson_title: string
  coach_name?: string | null
  membership_id: number | null
  success: boolean
  created_at: string
  id?: string
  lesson_date?: string
  lesson_time?: string
  lesson_end_time?: string
  location?: string
}

interface BroadcastMessage {
  type: string
  lesson_id: number
  success?: boolean
  lesson_title?: string
  error?: string
}

interface SubscribeResult {
  success: boolean
  error?: string
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(SYNC_CONFIG_STORE)) {
        db.createObjectStore(SYNC_CONFIG_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function getAuthToken(): Promise<AuthToken | null> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTH_TOKEN_STORE, 'readonly')
      const store = tx.objectStore(AUTH_TOKEN_STORE)
      const req = store.get(AUTH_TOKEN_KEY)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

async function getGoogleToken(key: string): Promise<string | null> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TOKEN_STORE, 'readonly')
      const store = tx.objectStore(TOKEN_STORE)
      const req = store.get(key)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

async function getGoogleTokenExpiry(): Promise<number | null> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TOKEN_STORE, 'readonly')
      const store = tx.objectStore(TOKEN_STORE)
      const req = store.get(TOKEN_EXPIRY_KEY)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}


async function refreshGoogleToken(): Promise<string | null> {
  const refreshToken = await getGoogleToken(GOOGLE_REFRESH_TOKEN_KEY)
  if (!refreshToken) return null

  try {
    const clientId = atob(__GOOGLE_CLIENT_ID__)
    const clientSecret = atob(__GOOGLE_CLIENT_SECRET__)

    const tokens = await refreshAccessToken(refreshToken, clientId, clientSecret)

    if (tokens.refreshToken) {
      saveGoogleToken(GOOGLE_REFRESH_TOKEN_KEY, tokens.refreshToken)
    }
    await saveGoogleTokenExpiry(tokens.expiry!)

    return tokens.accessToken
  } catch {
    return null
  }
}

async function getAutoSyncEnabled(): Promise<boolean> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SYNC_CONFIG_STORE, 'readonly')
      const store = tx.objectStore(SYNC_CONFIG_STORE)
      const req = store.get('auto_sync_enabled')
      req.onsuccess = () => resolve(req.result === '1')
      req.onerror = () => reject(req.error)
    })
  } catch {
    return false
  }
}

async function getLessonMapping(lessonId: number): Promise<string | undefined> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('lessonMappings', 'readonly')
      const store = tx.objectStore('lessonMappings')
      const req = store.get(lessonId)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return undefined
  }
}

async function saveLessonMapping(lessonId: number, eventId: string): Promise<void> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('lessonMappings', 'readwrite')
      const store = tx.objectStore('lessonMappings')
      const req = store.put(eventId, lessonId)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  } catch {
    // ignore
  }
}

async function syncLessonToCalendar(accessToken: string, calendarId: string, lesson: AutoSignupLesson): Promise<void> {
  const existingMapping = await getLessonMapping(lesson.id)
  if (existingMapping) return

  const endTime = lesson.end_time || lesson.time
  const eventData = {
    summary: `Arbox: ${lesson.box_categories?.name || 'Session'}`,
    description: `Coach: ${lesson.coach?.full_name || 'TBD'}\nLocation: ${lesson.locations_box?.location || 'TBD'}`,
    start: { dateTime: new Date(`${lesson.date} ${lesson.time}`).toISOString() },
    end: { dateTime: new Date(`${lesson.date} ${endTime}`).toISOString() },
    extendedProperties: { private: { arbox_lesson_id: String(lesson.id) } },
  }

  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(eventData),
  })

  if (!res.ok) {
    const isAuthError = res.status === 401 || res.status === 403
    if (isAuthError) return
    console.warn('[sw] failed to sync lesson', lesson.id, 'to Google Calendar:', res.status)
    return
  }

  const data = await res.json() as { id?: string }
  if (data.id) {
    await saveLessonMapping(lesson.id, data.id)
  }
}

async function getAutoSignupLessons(): Promise<AutoSignupLesson[]> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_SIGNUP_STORE, 'readonly')
      const store = tx.objectStore(AUTO_SIGNUP_STORE)
      const req = store.getAll()
      req.onsuccess = () => resolve((req.result || []) as AutoSignupLesson[])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

async function removeAutoSignupLesson(lessonId: number): Promise<void> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_SIGNUP_STORE, 'readwrite')
      const store = tx.objectStore(AUTO_SIGNUP_STORE)
      const req = store.delete(lessonId)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  } catch {
    // ignore
  }
}

async function saveAutoSignupAttempt(attempt: Omit<AutoSignupAttempt, 'id' | 'created_at'>): Promise<void> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite')
      const store = tx.objectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
      const entry: AutoSignupAttempt = {
        ...attempt,
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
      }
      const req = store.put(entry, entry.id)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  } catch {
    // ignore
  }
}

async function broadcastToClients(message: BroadcastMessage): Promise<void> {
  try {
    const clientsList = await clients.matchAll({ type: 'window' as any })
    for (const client of clientsList) {
      try {
        client.postMessage(message)
      } catch {
        // ignore
      }
    }

    try {
      const channel = new BroadcastChannel('arbox-sync')
      channel.postMessage({ type: 'auto-signup-result', ...message })
      channel.close()
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

async function subscribeToLesson(accessToken: string, scheduleId: number, membershipUserId: number): Promise<SubscribeResult> {
  // Hard cap on the sign-up call: a hung Arbox endpoint would otherwise block
  // the result notification indefinitely (Safari expects a visible
  // notification promptly after a push, and the service worker stays alive
  // for the whole waitUntil). Abort classifies as a failure like any other
  // network error.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(`${API_BASE}/api/v2/scheduleUser/insert`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accesstoken: accessToken,
        whitelabel: 'Arbox',
        referername: 'app',
        version: '15',
      },
      body: JSON.stringify({
        schedule_id: scheduleId,
        membership_user_id: membershipUserId,
        extras: { spot: null },
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      let errorMessage: string | undefined
      try {
        const body = await res.json()
        if (typeof body === 'string') {
          errorMessage = body
        } else if (Array.isArray(body?.messageToUser) && body.messageToUser.length > 0) {
          const first = body.messageToUser[0]
          errorMessage = typeof first?.message === 'string' ? first.message : JSON.stringify(first).slice(0, 200)
        } else if (Array.isArray(body?.error?.messageToUser) && body.error.messageToUser.length > 0) {
          const first = body.error.messageToUser[0]
          errorMessage = typeof first?.message === 'string' ? first.message : JSON.stringify(first).slice(0, 200)
        } else if (typeof body?.message === 'string') {
          errorMessage = body.message
        } else if (body?.error && typeof body.error === 'object') {
          const err = body.error
          errorMessage = typeof err.messageToUser === 'string' ? err.messageToUser
            : typeof err.message === 'string' ? err.message
            : JSON.stringify(err).slice(0, 200)
        } else if (Array.isArray(body)) {
          const first = body[0]
          errorMessage = typeof first?.message === 'string' ? first.message : JSON.stringify(first).slice(0, 200)
        } else {
          errorMessage = JSON.stringify(body).slice(0, 200)
        }
      } catch {
        const text = await res.text()
        if (text) {
          try {
            const parsed = JSON.parse(text)
            if (typeof parsed === 'string') {
              errorMessage = parsed
            } else if (Array.isArray(parsed?.messageToUser) && parsed.messageToUser.length > 0) {
              const first = parsed.messageToUser[0]
              errorMessage = typeof first?.message === 'string' ? first.message : JSON.stringify(first).slice(0, 200)
            } else if (typeof parsed?.message === 'string') {
              errorMessage = parsed.message
            } else {
              errorMessage = JSON.stringify(parsed).slice(0, 200)
            }
          } catch {
            errorMessage = text.slice(0, 200)
          }
        }
      }
      return { success: false, error: errorMessage }
    }

    const text = await res.text()
    try {
      JSON.parse(text)
      return { success: true }
    } catch {
      if (!text || text === 'null' || text === '{}') return { success: false, error: 'Empty response from server' }
      return { success: true }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { success: false, error: 'Sign-up timed out — check your schedule to see if it went through.' }
    }
    return { success: false, error: err?.message || 'Network error during signup' }
  } finally {
    clearTimeout(timeout)
  }
}

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', () => {
  return clients.claim()
})

async function processAutoSignups(): Promise<void> {
  try {
    await runAutoSignups()
  } catch (err: any) {
    // Safari treats silent pushes as a broken promise: it revokes
    // notification permission and, after repeated misses, deletes the push
    // subscription for the whole origin. Nothing may exit without a visible
    // notification.
    try {
      await self.registration.showNotification('Auto-signup failed', {
        body: err?.message || 'Something went wrong while signing you up.',
        icon: '/logo.png',
        tag: 'signup-status',
      })
    } catch {
      // notification itself failed — nothing left we can do
    }
  }
}

async function runAutoSignups(): Promise<void> {
  await (async () => {
    const token = await getAuthToken()
    if (!token) {
      await self.registration.showNotification('Auto-signup failed', {
        body: 'Not authenticated. Please log in to the app.',
        icon: '/logo.png',
        tag: 'signup-status',
      })
      return
    }

    const lessons = await getAutoSignupLessons()
    if (!lessons.length) {
      // Worker alarm rows exist but the local store doesn't (cleared site
      // data, lost IDB). Staying silent would violate Safari's show-a-
      // notification contract, so surface the divergence instead.
      await self.registration.showNotification('Suparbox', {
        body: 'No pending lesson sign-ups were found — turn an alarm back on if you expected one.',
        icon: '/logo.png',
        tag: 'signup-status',
      })
      return
    }

    const now = new Date()
    const upcomingLessons = lessons.filter((lesson: AutoSignupLesson) => {
      const alarmTime = lesson.alarm_time ? new Date(lesson.alarm_time) : null
      if (!alarmTime || isNaN(alarmTime.getTime())) return false
      return alarmTime <= now
    })

    let processed = 0
    let skipped = 0
    for (const lesson of upcomingLessons) {
      const scheduleId = lesson.id
      const membershipUserId = lesson.membership_id ?? null
      if (!membershipUserId) {
        skipped++
        continue
      }
      processed++

      const lessonLabel = `${lesson.box_categories?.name || ''} ${lesson.coach?.full_name || ''}`.trim()

      // In-progress notification BEFORE the sign-up call: it is network-bound
      // and can take seconds (or hang up to the 15s cap), while Safari revokes
      // push permission when a push arrives without a prompt visible
      // notification. The result notifications below reuse the same tag, so
      // they replace this one in place instead of stacking. Silent: it is a
      // progress indicator, not an event.
      try {
        await self.registration.showNotification('Signing you up…', {
          body: lessonLabel ? `Working on your sign-up for ${lessonLabel}…` : 'Working on your lesson sign-up…',
          icon: '/logo.png',
          tag: `signup-${scheduleId}`,
          silent: true,
          data: { url: `/schedule?highlight=${scheduleId}` },
        })
      } catch {
        // best effort — the result notification below is what matters
      }

      const result = await subscribeToLesson(token.accessToken, scheduleId, membershipUserId)

      if (result.success) {
        await removeAutoSignupLesson(scheduleId)
        await saveAutoSignupAttempt({
          lesson_id: scheduleId,
          lesson_title: lessonLabel,
          coach_name: lesson.coach?.full_name || null,
          membership_id: membershipUserId,
          success: true,
          lesson_date: lesson.date,
          lesson_time: lesson.time,
          lesson_end_time: lesson.end_time ?? undefined,
          location: lesson.locations_box?.location ?? undefined,
        })

        // Result replaces the in-progress notification via the shared tag.
        // It fires before the best-effort calendar sync: a token hiccup there
        // (the `continue` below) must not swallow the notification.
        try {
          await broadcastToClients({ type: 'auto-signup-result', lesson_id: scheduleId, success: true, lesson_title: lessonLabel })
        } catch {
          // UI refresh is best-effort; the notification is the contract
        }
        await self.registration.showNotification('Auto-signed up!', {
          body: lessonLabel || 'You\'ve been signed up for the lesson.',
          icon: '/logo.png',
          tag: `signup-${scheduleId}`,
          data: { url: `/schedule?highlight=${scheduleId}` },
        })

        try {
          const autoSyncEnabled = await getAutoSyncEnabled()
          if (autoSyncEnabled) {
            let googleToken = await getGoogleToken(GOOGLE_ACCESS_TOKEN_KEY)
            const calendarId = await getGoogleToken(CALENDAR_ID_KEY)
            if (googleToken && calendarId) {
              const expiry = await getGoogleTokenExpiry()
              if (!isTokenFresh(expiry ?? undefined)) {
                googleToken = await refreshGoogleToken()
                if (!googleToken) continue
              }
              await syncLessonToCalendar(googleToken, calendarId, lesson)
            }
          }
        } catch {
          // ignore calendar sync errors
        }
      } else {
        await removeAutoSignupLesson(scheduleId)
        await saveAutoSignupAttempt({
          lesson_id: scheduleId,
          lesson_title: lessonLabel,
          coach_name: lesson.coach?.full_name || null,
          membership_id: membershipUserId,
          success: false,
          error: result.error,
          lesson_date: lesson.date,
          lesson_time: lesson.time,
          lesson_end_time: lesson.end_time ?? undefined,
          location: lesson.locations_box?.location ?? undefined,
        })
        try {
          await broadcastToClients({ type: 'auto-signup-result', lesson_id: scheduleId, success: false, lesson_title: lessonLabel, error: result.error })
        } catch {
          // UI refresh is best-effort; the notification is the contract
        }
        await self.registration.showNotification('Auto-signup failed', {
          body: result.error ? `${result.error}` : (lessonLabel ? `Could not sign you up for ${lessonLabel}.` : 'Could not sign you up. Check the app.'),
          icon: '/logo.png',
          tag: `signup-${scheduleId}`,
          data: { url: `/schedule?highlight=${scheduleId}` },
        })
      }
    }

    if (!processed) {
      // Nothing was signed up — no lesson was due (device clock skew) or
      // every entry was skipped. The push still owes a visible notification.
      await self.registration.showNotification('Suparbox', {
        body: skipped
          ? 'Some pending sign-ups are missing account details and were skipped.'
          : 'No lesson sign-ups were due right now.',
        icon: '/logo.png',
        tag: 'signup-status',
      })
    }
  })()
}

self.addEventListener('push', (event: PushEvent) => {
  event.waitUntil(processAutoSignups())
})

// Dev-only test hook: run the auto-signup flow without a real push service.
// From the page console (works in any browser, incl. Firefox):
//   navigator.serviceWorker.ready.then(r => r.active?.postMessage({ type: 'simulate-push' }))
if (import.meta.env.DEV) {
  self.addEventListener('message', (event: MessageEvent) => {
    if ((event.data as { type?: string } | null)?.type === 'simulate-push') {
      event.waitUntil(processAutoSignups())
    }
  })
}

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()

  const notificationData = event.notification.data as { url?: string } | undefined
  const urlToOpen = notificationData?.url || '/'

  event.waitUntil(
    clients.matchAll({ type: 'window' as any }).then((clientList) => {
      for (const client of clientList) {
        if ('url' in client && client.url === urlToOpen && 'focus' in client) {
          return (client as WindowClient).focus()
        }
      }
      return clients.openWindow(urlToOpen)
    })
  )
})

// @ts-nocheck
// Service Worker - handles push events with lesson signup data
// Compile separately (target ES2017 or lower, no module bundler)


const DB_NAME = 'SuparboxSyncDB'
const AUTH_STORE_KEY = 'authTokens'
const AUTO_SIGNUP_STORE = 'autoSignupLessons'
const AUTO_SIGNUP_ATTEMPTS_STORE = 'autoSignupAttempts'
const SYNC_CONFIG_STORE = 'syncConfig'
const TOKEN_EXPIRY_KEY = 'access_token_expiry'
const API_BASE = 'https://apiappv2.arboxapp.com'

const GOOGLE_TOKEN_MAX_AGE_MS = 30 * 60 * 1000

function openDb(): Promise<IDBDatabase> {
  console.log('[sw] opening DB:', DB_NAME)
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 8)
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

async function getAuthToken(): Promise<{ accessToken: string; refreshToken: string } | null> {
  console.log('[sw] fetching auth token from IndexedDB')
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTH_STORE_KEY, 'readonly')
      const store = tx.objectStore(AUTH_STORE_KEY)
      const req = store.get('arbox_auth_token_v1')
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.log('[sw] error getting auth token:', e)
    return null
  }
}

async function getGoogleToken(key: string): Promise<string | null> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('googleTokens', 'readonly')
      const store = tx.objectStore('googleTokens')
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
      const tx = db.transaction('googleTokens', 'readonly')
      const store = tx.objectStore('googleTokens')
      const req = store.get(TOKEN_EXPIRY_KEY)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    })
  } catch {
    return null
  }
}

async function isGoogleTokenFresh(): Promise<boolean> {
  const expiry = await getGoogleTokenExpiry()
  if (!expiry) return false
  const now = Date.now()
  const bufferMs = 5 * 60 * 1000
  console.log('[sw] google token expiry:', new Date(expiry).toISOString(), 'now:', new Date(now).toISOString())
  return now < expiry - bufferMs
}

async function refreshGoogleToken(): Promise<string | null> {
  const refreshToken = await getGoogleToken('refresh_token')
  if (!refreshToken) {
    console.log('[sw] no refresh token available')
    return null
  }

  try {
    const clientId = atob(__GOOGLE_CLIENT_ID__)
    const clientSecret = atob(__GOOGLE_CLIENT_SECRET__)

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
      console.log('[sw] token refresh failed:', err?.error_description || res.status)
      return null
    }

    const data = await res.json() as { access_token: string; expires_in?: number; refresh_token?: string }

    if (data.refresh_token) {
      const db = await openDb()
      const tx = db.transaction('googleTokens', 'readwrite')
      const store = tx.objectStore('googleTokens')
      store.put(data.refresh_token, 'refresh_token')
    }

    const expiryTime = Date.now() + (data.expires_in ?? 3600) * 1000
    const db2 = await openDb()
    const tx2 = db2.transaction('googleTokens', 'readwrite')
    const store2 = tx2.objectStore('googleTokens')
    store2.put(expiryTime, TOKEN_EXPIRY_KEY)

    return data.access_token
  } catch (e) {
    console.log('[sw] token refresh error:', e)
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

async function syncLessonToCalendar(accessToken: string, calendarId: string, lesson: typeof lessons[0]): Promise<void> {
  const existingMapping = await getLessonMapping(lesson.id)
  if (existingMapping) return

  const eventData = {
    summary: `Arbox: ${lesson.box_categories?.name || 'Session'}`,
    description: `Coach: ${lesson.coach?.full_name || 'TBD'}\nLocation: ${lesson.locations_box?.location || 'TBD'}`,
    start: { dateTime: new Date(`${lesson.date} ${lesson.time}`).toISOString() },
    end: { dateTime: new Date(`${lesson.date} ${lesson.end_time || lesson.time}`).toISOString() },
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
    if (isAuthError) {
      console.log('[sw] calendar auth error for lesson', lesson.id, '- token likely expired')
      return
    }
    console.warn('[sw] failed to sync lesson', lesson.id, 'to Google Calendar:', res.status)
    return
  }

  const data = await res.json()
  if (data.id) {
    await saveLessonMapping(lesson.id, data.id)
    console.log('[sw] synced lesson', lesson.id, 'to Google Calendar event', data.id)
  }
}

async function getAutoSignupLessons(): Promise<Array<{ id: number; date: string; time: string; membership_id?: number | null; alarm_time?: string; coach?: { full_name?: string }; box_categories?: { name?: string } }>> {
  console.log('[sw] fetching auto-signup lessons from IndexedDB')
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_SIGNUP_STORE, 'readonly')
      const store = tx.objectStore(AUTO_SIGNUP_STORE)
      const req = store.getAll()
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.log('[sw] error getting auto-signup lessons:', e)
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
  } catch (e) {
    console.log('[sw] error removing auto-signup lesson:', e)
  }
}

async function saveAutoSignupAttempt(attempt: { lesson_id: number; lesson_title: string; coach_name?: string | null; membership_id: number | null; success: boolean }): Promise<void> {
  try {
    const db = await openDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite')
      const store = tx.objectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
      const entry = { ...attempt, id: crypto.randomUUID(), created_at: new Date().toISOString() }
      const req = store.put(entry, entry.id)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.log('[sw] error saving auto-signup attempt:', e)
  }
}

async function broadcastToClients(message: { type: string; lesson_id: number; success?: boolean; lesson_title?: string }): Promise<void> {
  try {
    console.log('[sw] broadcasting to clients:', message)
    const clientsList = await clients.matchAll({ type: 'window' })
    console.log('[sw] found', clientsList.length, 'clients')
    for (const client of clientsList) {
      try {
        console.log('[sw] posting message to client:', client.id)
        client.postMessage(message)
      } catch (e) {
        console.log('[sw] failed to post message to client:', e)
      }
    }

    // Also broadcast via BroadcastChannel for reliability
    try {
      const channel = new BroadcastChannel('arbox-sync')
      channel.postMessage({ type: 'auto-signup-result', ...message })
      channel.close()
    } catch (e) {
      console.log('[sw] broadcast channel error:', e)
    }
  } catch (e) {
    console.log('[sw] error broadcasting to clients:', e)
  }
}

async function subscribeToLesson(accessToken: string, scheduleId: number, membershipUserId: number): Promise<boolean> {
  const url = `${API_BASE}/api/v2/scheduleUser/insert`
  console.log('[sw] subscribing to lesson:', scheduleId, 'membership:', membershipUserId)
  try {
    const res = await fetch(url, {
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
    })

    console.log('[sw] subscribe response status:', res.status)

    if (!res.ok) return false

    const text = await res.text()
    try {
      JSON.parse(text)
      console.log('[sw] subscription successful')
      return true
    } catch {
      const ok = !!text && text !== 'null' && text !== '{}'
      console.log('[sw] subscription result:', ok, 'body:', text.slice(0, 100))
      return ok
    }
  } catch (e) {
    console.log('[sw] error subscribing to lesson:', e)
    return false
  }
}

self.addEventListener('install', () => {
  console.log('[sw] installing...')
  self.skipWaiting()
})

self.addEventListener('activate', () => {
  console.log('[sw] activated')
  return clients.claim()
})

self.addEventListener('push', (event: PushEvent) => {
  console.log('[sw] push event received, checking for pending auto-signups...')

  event.waitUntil((async () => {
    const token = await getAuthToken()
    if (!token) {
      console.log('[sw] no auth token found, cannot signup')
      await self.registration.showNotification('Auto-signup failed', {
        body: 'Not authenticated. Please log in to the app.',
        icon: '/logo.png',
      })
      return
    }

    const lessons = await getAutoSignupLessons()
    console.log('[sw] loaded', lessons.length, 'lessons from IndexedDB')
    for (const l of lessons) {
      console.log('[sw] lesson:', l.id, 'alarm_time:', l.alarm_time, 'membership_id:', l.membership_id)
    }
    if (!lessons.length) {
      console.log('[sw] no auto-signup lessons found')
      return
    }

    const now = new Date()
    console.log('[sw] current time:', now.toISOString())
    const upcomingLessons = lessons.filter((lesson: any) => {
      const alarmTime = lesson.alarm_time ? new Date(lesson.alarm_time) : null
      if (!alarmTime || isNaN(alarmTime.getTime())) return false
      console.log('[sw] lesson', lesson.id, 'alarm:', alarmTime.toISOString(), '<= now?', alarmTime <= now)
      return alarmTime <= now
    })

    console.log('[sw] found', upcomingLessons.length, 'lessons past alarm time')

    for (const lesson of upcomingLessons) {
      const scheduleId = lesson.id
      const membershipUserId = lesson.membership_id ?? null
      if (!membershipUserId) {
        console.log('[sw] no membership_id for lesson:', scheduleId)
        continue
      }
      const lessonLabel = `${lesson.box_categories?.name || ''} ${lesson.coach?.full_name || ''}`.trim()

      console.log('[sw] attempting signup for:', scheduleId, lessonLabel)
      const success = await subscribeToLesson(token.accessToken, scheduleId, membershipUserId)

      if (success) {
        await removeAutoSignupLesson(scheduleId)
        await saveAutoSignupAttempt({ lesson_id: scheduleId, lesson_title: lessonLabel, coach_name: lesson.coach?.full_name || null, membership_id: membershipUserId, success: true, lesson_date: lesson.date, lesson_time: lesson.time, lesson_end_time: lesson.end_time ?? undefined, location: lesson.locations_box?.location ?? undefined })

        // Calendar sync if auto-sync enabled and connected
        try {
          const autoSyncEnabled = await getAutoSyncEnabled()
          if (autoSyncEnabled) {
            let googleToken = await getGoogleToken('access_token')
            const calendarId = await getGoogleToken('arbox_calendar_id')
            if (googleToken && calendarId) {
              const fresh = await isGoogleTokenFresh()
              console.log('[sw] token freshness before lesson sync:', fresh)
              if (!fresh) {
                console.log('[sw] attempting to refresh google token...')
                const newToken = await refreshGoogleToken()
                if (newToken) {
                  googleToken = newToken
                  console.log('[sw] token refreshed successfully in service worker')
                } else {
                  console.log('[sw] could not refresh google token, skipping calendar sync only')
                }
              }
              if (googleToken) {
                await syncLessonToCalendar(googleToken, calendarId, lesson)
              }
            }
          }
        } catch (e) {
          console.log('[sw] calendar sync error:', e)
        }

        await broadcastToClients({ type: 'auto-signup-result', lesson_id: scheduleId, success: true, lesson_title: lessonLabel })
        console.log('[sw] showing success notification for lesson:', scheduleId)
        await self.registration.showNotification('Auto-signed up!', {
          body: lessonLabel || 'You\'ve been signed up for the lesson.',
          icon: '/logo.png',
          tag: `signup-${scheduleId}`,
          data: { url: `/schedule?highlight=${scheduleId}` },
        })
      } else {
        await saveAutoSignupAttempt({ lesson_id: scheduleId, lesson_title: lessonLabel, coach_name: lesson.coach?.full_name || null, membership_id: membershipUserId, success: false, lesson_date: lesson.date, lesson_time: lesson.time, lesson_end_time: lesson.end_time ?? undefined, location: lesson.locations_box?.location ?? undefined })
        await broadcastToClients({ type: 'auto-signup-result', lesson_id: scheduleId, success: false, lesson_title: lessonLabel })
        console.log('[sw] showing failure notification for lesson:', scheduleId)
        await self.registration.showNotification('Auto-signup failed', {
          body: lessonLabel ? `Could not sign you up for ${lessonLabel}.` : 'Could not sign you up. Check the app.',
          icon: '/logo.png',
          tag: `signup-${scheduleId}`,
          data: { url: `/schedule?highlight=${scheduleId}` },
        })
      }
    }
  })())
})

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  console.log('[sw] notification clicked, tag:', event.notification.tag)
  event.notification.close()

  const notificationData = event.notification.data as { url?: string } | undefined
  const urlToOpen = notificationData?.url || '/'
  console.log('[sw] opening URL:', urlToOpen)

  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientList) => {
      // Check if there's already a window open on the target URL
      for (const client of clientList) {
        if (client.url === urlToOpen && 'focus' in client) {
          console.log('[sw] focusing existing window')
          return (client as WindowClient).focus()
        }
      }
      // No window open, open a new one
      console.log('[sw] opening new window')
      return clients.openWindow(urlToOpen)
    })
  )
})

// @ts-nocheck
// Service Worker - handles push events with lesson signup data
// Compile separately (target ES2017 or lower, no module bundler)


const DB_NAME = 'SuparboxSyncDB'
const AUTH_STORE_KEY = 'authTokens'
const AUTO_SIGNUP_STORE = 'autoSignupLessons'
const AUTO_SIGNUP_ATTEMPTS_STORE = 'autoSignupAttempts'
const API_BASE = 'https://apiappv2.arboxapp.com'

function openDb(): Promise<IDBDatabase> {
  console.log('[sw] opening DB:', DB_NAME)
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME)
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

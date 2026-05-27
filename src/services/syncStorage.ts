const DB_NAME = 'SuparboxSyncDB'
const STORE_NAME = 'lessonMappings'
const TOKEN_STORE = 'googleTokens'
const AUTH_TOKEN_STORE = 'authTokens'
const AUTO_SIGNUP_STORE = 'autoSignupLessons'
const AUTO_SIGNUP_ATTEMPTS_STORE = 'autoSignupAttempts'
const SYNC_CONFIG_STORE = 'syncConfig'

import type { ArboxLesson, ArboxTokens } from '../api/arbox'

export async function getDb() {
  console.log('[db] opening DB:', DB_NAME, 'v6')
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 8)
    request.onupgradeneeded = () => {
      console.log('[db] upgrade needed')
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
      if (!db.objectStoreNames.contains(TOKEN_STORE)) {
        db.createObjectStore(TOKEN_STORE)
      }
      if (!db.objectStoreNames.contains(AUTH_TOKEN_STORE)) {
        console.log('[db] creating authTokens store')
        db.createObjectStore(AUTH_TOKEN_STORE)
      }
      if (!db.objectStoreNames.contains(AUTO_SIGNUP_STORE)) {
        console.log('[db] creating autoSignupLessons store')
        db.createObjectStore(AUTO_SIGNUP_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(AUTO_SIGNUP_ATTEMPTS_STORE)) {
        console.log('[db] creating autoSignupAttempts store')
        db.createObjectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
      }
      if (!db.objectStoreNames.contains(SYNC_CONFIG_STORE)) {
        console.log('[db] creating syncConfig store')
        db.createObjectStore(SYNC_CONFIG_STORE)
      }
    }
    request.onsuccess = () => {
      console.log('[db] opened successfully')
      resolve(request.result)
    }
    request.onerror = () => {
      console.error('[db] open error:', request.error)
      reject(request.error)
    }
  })
}

export async function getMapping(lessonId: number): Promise<string | undefined> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] getMapping:', lessonId)
    const transaction = db.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.get(lessonId)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveMapping(lessonId: number, eventId: string): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] saveMapping:', lessonId, eventId)
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.put(eventId, lessonId)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function deleteMapping(lessonId: number): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] deleteMapping:', lessonId)
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.delete(lessonId)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function getAllMappings(): Promise<Record<number, string>> {
  console.log('[db] getAllMappings')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.openCursor()
    const results: Record<number, string> = {}
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        results[cursor.key as number] = cursor.value
        cursor.continue()
      } else {
        console.log('[db] getAllMappings done:', Object.keys(results).length, 'entries')
        resolve(results)
      }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function getGoogleToken(key: string): Promise<string | undefined> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] getGoogleToken:', key)
    const transaction = db.transaction(TOKEN_STORE, 'readonly')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveGoogleToken(key: string, value: string): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] saveGoogleToken:', key)
    const transaction = db.transaction(TOKEN_STORE, 'readwrite')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.put(value, key)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function deleteGoogleToken(key: string): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] deleteGoogleToken:', key)
    const transaction = db.transaction(TOKEN_STORE, 'readwrite')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.delete(key)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

const TOKEN_EXPIRY_KEY = 'access_token_expiry'

export async function saveGoogleTokenExpiry(timestamp: number): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] saveGoogleTokenExpiry:', timestamp)
    const transaction = db.transaction(TOKEN_STORE, 'readwrite')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.put(timestamp, TOKEN_EXPIRY_KEY)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function getGoogleTokenExpiry(): Promise<number | undefined> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] getGoogleTokenExpiry')
    const transaction = db.transaction(TOKEN_STORE, 'readonly')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.get(TOKEN_EXPIRY_KEY)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function deleteGoogleTokenExpiry(): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    console.log('[db] deleteGoogleTokenExpiry')
    const transaction = db.transaction(TOKEN_STORE, 'readwrite')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.delete(TOKEN_EXPIRY_KEY)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export function isGoogleTokenFresh(expiry?: number): boolean {
  if (!expiry) return false
  const now = Date.now()
  const bufferMs = 5 * 60 * 1000
  console.log('[db] google token expiry:', new Date(expiry).toISOString(), 'now:', new Date(now).toISOString())
  return now < expiry - bufferMs
}

// Calendar ID storage (reuses TOKEN_STORE as a generic key-value store)
const CALENDAR_ID_KEY = 'arbox_calendar_id'

export async function getCalendarId(): Promise<string | undefined> {
  return getGoogleToken(CALENDAR_ID_KEY)
}

export async function saveCalendarId(value: string): Promise<void> {
  return saveGoogleToken(CALENDAR_ID_KEY, value)
}

export async function deleteCalendarId(): Promise<void> {
  return deleteGoogleToken(CALENDAR_ID_KEY)
}

// Persist lessons the user deleted on Google so full sync doesn't re-add them.
// Key format: "cancelled_lesson_{id}", value: "1"
const CANCELLED_PREFIX = 'cancelled_lesson_'

export async function getCancelledLessons(): Promise<Set<number>> {
  console.log('[db] getCancelledLessons')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(TOKEN_STORE, 'readonly')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.openCursor()
    const results = new Set<number>()
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        console.log('[db] cursor key:', cursor.key, 'value:', cursor.value)
        if (typeof cursor.key === 'string' && cursor.key.startsWith(CANCELLED_PREFIX)) {
          const id = parseInt(cursor.key.slice(CANCELLED_PREFIX.length), 10)
          if (!isNaN(id)) results.add(id)
        }
        cursor.continue()
      } else {
        console.log('[db] getCancelledLessons done:', [...results])
        resolve(results)
      }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function markLessonCancelled(lessonId: number): Promise<void> {
  return saveGoogleToken(CANCELLED_PREFIX + lessonId, '1')
}

export async function unmarkLessonCancelled(lessonId: number): Promise<void> {
  return deleteGoogleToken(CANCELLED_PREFIX + lessonId)
}

// Persist lessons the user explicitly unsynced so full sync doesn't re-add them.
// Key format: "unsynced_lesson_{id}", value: "1"
const UNSYNCED_PREFIX = 'unsynced_'

export async function getUnsyncedLessons(): Promise<Set<number>> {
  console.log('[db] getUnsyncedLessons')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(TOKEN_STORE, 'readonly')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.openCursor()
    const results = new Set<number>()
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        if (typeof cursor.key === 'string' && cursor.key.startsWith(UNSYNCED_PREFIX)) {
          const id = parseInt(cursor.key.slice(UNSYNCED_PREFIX.length), 10)
          if (!isNaN(id)) results.add(id)
        }
        cursor.continue()
      } else {
        console.log('[db] getUnsyncedLessons done:', [...results])
        resolve(results)
      }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function markLessonUnsynced(lessonId: number): Promise<void> {
  return saveGoogleToken(UNSYNCED_PREFIX + lessonId, '1')
}

export async function unmarkLessonUnsynced(lessonId: number): Promise<void> {
  return deleteGoogleToken(UNSYNCED_PREFIX + lessonId)
}

/**
 * Remove cancelled entries whose lesson IDs have passed.
 * Call this periodically during sync to keep storage bounded.
 */
export async function cleanupExpiredData(lessons: ArboxLesson[]): Promise<void> {
  console.log('[db] cleanupExpiredData:', lessons.length, 'lessons')
  const db = await getDb()
  const futureLessonIds = new Set<number>()
  for (const l of lessons) {
    if (l.past === 0 || l.past === false) {
      futureLessonIds.add(l.id)
    }
  }

  // Remove cancelled and unsynced entries for lessons not in the future set
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(TOKEN_STORE, 'readwrite')
    const store = transaction.objectStore(TOKEN_STORE)
    const request = store.openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        const key = cursor.key
        console.log('[db] cleanup cursor:', key, typeof key)
        if (typeof key === 'string' && (key.startsWith(CANCELLED_PREFIX) || key.startsWith(UNSYNCED_PREFIX))) {
          const id = parseInt(key.split('_').pop()!, 10)
          if (!isNaN(id) && !futureLessonIds.has(id)) {
            console.log('[db] deleting expired entry:', key)
            cursor.delete()
          }
        }
        cursor.continue()
      } else {
        console.log('[db] cleanupExpiredData done')
        resolve()
      }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function getAuthToken(): Promise<ArboxTokens | undefined> {
  console.log('[db] getAuthToken')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTH_TOKEN_STORE, 'readonly')
    const store = transaction.objectStore(AUTH_TOKEN_STORE)
    const request = store.get('arbox_auth_token_v1')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveAuthToken(tokens: ArboxTokens | null): Promise<void> {
  console.log('[db] saveAuthToken:', tokens ? 'present' : 'null')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTH_TOKEN_STORE, 'readwrite')
    const store = transaction.objectStore(AUTH_TOKEN_STORE)
    const request = tokens ? store.put(tokens, 'arbox_auth_token_v1') : store.delete('arbox_auth_token_v1')
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function deleteAuthToken(): Promise<void> {
  return saveAuthToken(null)
}

// Auto-signup lessons (selected from weekly schedule)
export type AutoSignupEntry = {
  lesson: ArboxLesson
  membership_id: number | null
  alarm_time: string
}

export async function getAutoSignupLessons(): Promise<AutoSignupEntry[]> {
  console.log('[db] getAutoSignupLessons')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_STORE, 'readonly')
    const store = transaction.objectStore(AUTO_SIGNUP_STORE)
    const request = store.getAll()
    request.onsuccess = () => {
      const raw = request.result as any[]
      resolve(raw.map((l: any) => {
        const lessonFields: Record<string, unknown> = {}
        for (const key of Object.keys(l)) {
          if (!['membership_id', 'alarm_time'].includes(key)) {
            lessonFields[key] = l[key]
          }
        }
        return {
          lesson: lessonFields as ArboxLesson,
          membership_id: l.membership_id ?? null,
          alarm_time: l.alarm_time || '',
        }
      }))
    }
    request.onerror = () => reject(request.error)
  })
}

export async function saveAutoSignupLessons(entries: AutoSignupEntry[]): Promise<void> {
  console.log('[db] saveAutoSignupLessons:', entries.length, 'entries')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_STORE, 'readwrite')
    const store = transaction.objectStore(AUTO_SIGNUP_STORE)
    for (const entry of entries) {
      store.put({ ...entry.lesson, membership_id: entry.membership_id, alarm_time: entry.alarm_time })
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function saveAutoSignupLesson(entry: AutoSignupEntry): Promise<void> {
  console.log('[db] saveAutoSignupLesson:', entry.lesson.id, entry.lesson.date, entry.lesson.time)
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_STORE, 'readwrite')
    const store = transaction.objectStore(AUTO_SIGNUP_STORE)
    const request = store.put({ ...entry.lesson, membership_id: entry.membership_id, alarm_time: entry.alarm_time })
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function deleteAutoSignupLesson(lessonId: number): Promise<void> {
  console.log('[db] deleteAutoSignupLesson:', lessonId)
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_STORE, 'readwrite')
    const store = transaction.objectStore(AUTO_SIGNUP_STORE)
    const request = store.delete(lessonId)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function hasAutoSignupLesson(lessonId: number): Promise<boolean> {
  console.log('[db] hasAutoSignupLesson:', lessonId)
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_STORE, 'readonly')
    const store = transaction.objectStore(AUTO_SIGNUP_STORE)
    const request = store.get(lessonId)
    request.onsuccess = () => resolve(!!request.result)
    request.onerror = () => reject(request.error)
  })
}

const ALARM_UUID_PREFIX = 'alarm_uuid_'

export function saveAlarmUuid(lessonId: number, uuid: string): void {
  try { localStorage.setItem(ALARM_UUID_PREFIX + lessonId, uuid) } catch {}
}

export function deleteAlarmUuid(lessonId: number): void {
  try { localStorage.removeItem(ALARM_UUID_PREFIX + lessonId) } catch {}
}

export function getAlarmUuid(lessonId: number): string | null {
  try { return localStorage.getItem(ALARM_UUID_PREFIX + lessonId) } catch { return null }
}

// Auto-signup attempt tracking (success/failure results from service worker)
export type AutoSignupAttempt = {
  id: string
  lesson_id: number
  lesson_title: string
  coach_name?: string | null
  membership_id: number | null
  success: boolean
  created_at: string
  lesson_date?: string
  lesson_time?: string
  lesson_end_time?: string
  location?: string
}

export async function getAutoSignupAttempts(): Promise<AutoSignupAttempt[]> {
  console.log('[db] getAutoSignupAttempts')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_ATTEMPTS_STORE, 'readonly')
    const store = transaction.objectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
    const request = store.getAll()
    request.onsuccess = () => resolve((request.result || []) as AutoSignupAttempt[])
    request.onerror = () => reject(request.error)
  })
}

export async function saveAutoSignupAttempt(attempt: Omit<AutoSignupAttempt, 'id' | 'created_at'>): Promise<void> {
  console.log('[db] saveAutoSignupAttempt:', attempt.lesson_id, attempt.success)
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite')
    const store = transaction.objectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
    const entry: AutoSignupAttempt = {
      ...attempt,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    }
    const request = store.put(entry, entry.id)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function clearAutoSignupAttempts(): Promise<void> {
  console.log('[db] clearAutoSignupAttempts')
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite')
    const store = transaction.objectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
    const request = store.clear()
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

export async function cleanupExpiredAttempts(lessons: ArboxLesson[]): Promise<void> {
  console.log('[db] cleanupExpiredAttempts:', lessons.length, 'lessons')
  const db = await getDb()
  const futureLessonIds = new Set<number>()
  for (const l of lessons) {
    if (l.past === 0 || l.past === false) {
      futureLessonIds.add(l.id)
    }
  }

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite')
    const store = transaction.objectStore(AUTO_SIGNUP_ATTEMPTS_STORE)
    const request = store.openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        const attempt = cursor.value as AutoSignupAttempt
        if (!futureLessonIds.has(attempt.lesson_id)) {
          cursor.delete()
        }
        cursor.continue()
      } else {
        console.log('[db] cleanupExpiredAttempts done')
        resolve()
      }
    }
    request.onerror = () => reject(request.error)
  })
}

export async function getAutoSyncEnabled(): Promise<boolean> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_CONFIG_STORE, 'readonly')
    const store = tx.objectStore(SYNC_CONFIG_STORE)
    const req = store.get('auto_sync_enabled')
    req.onsuccess = () => resolve(req.result === '1')
    req.onerror = () => reject(req.error)
  })
}

export async function saveAutoSyncEnabled(enabled: boolean): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_CONFIG_STORE, 'readwrite')
    const store = tx.objectStore(SYNC_CONFIG_STORE)
    const req = store.put(enabled ? '1' : '0', 'auto_sync_enabled')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

export async function deleteAutoSyncEnabled(): Promise<void> {
  return saveAutoSyncEnabled(false)
}

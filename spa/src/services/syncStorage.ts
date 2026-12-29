import {
  DB_NAME,
  DB_VERSION,
  STORE_NAME,
  TOKEN_STORE,
  AUTH_TOKEN_STORE,
  AUTO_SIGNUP_STORE,
  AUTO_SIGNUP_ATTEMPTS_STORE,
  SYNC_CONFIG_STORE,
  AUTH_TOKEN_KEY,
  AUTO_SYNC_ENABLED_KEY,
  CALENDAR_ID_KEY
} from './dbConfig'
import type { ArboxLesson, ArboxTokens } from '../api/types'

export async function getDb() {
  console.log('[db] opening DB:', DB_NAME, 'v', DB_VERSION)
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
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

async function dbOp<T>(
  storeName: string,
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<any>
): Promise<T> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode)
    const store = transaction.objectStore(storeName)
    const request = op(store) as IDBRequest<T>
    request.onsuccess = () => resolve(request.result as T)
    request.onerror = () => reject(request.error)
  })
}

async function dbTx(
  storeName: string,
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => void
): Promise<void> {
  const db = await getDb()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode)
    const store = transaction.objectStore(storeName)
    op(store)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
  })
}

export async function getMapping(lessonId: number): Promise<string | undefined> {
  console.log('[db] getMapping:', lessonId)
  return dbOp(STORE_NAME, 'readonly', s => s.get(lessonId))
}

export async function saveMapping(lessonId: number, eventId: string): Promise<void> {
  console.log('[db] saveMapping:', lessonId, eventId)
  return dbOp(STORE_NAME, 'readwrite', s => s.put(eventId, lessonId))
}

export async function deleteMapping(lessonId: number): Promise<void> {
  console.log('[db] deleteMapping:', lessonId)
  return dbOp(STORE_NAME, 'readwrite', s => s.delete(lessonId))
}

export async function getAllMappings(): Promise<Record<number, string>> {
  console.log('[db] getAllMappings')
  const results: Record<number, string> = {}
  return dbTx(STORE_NAME, 'readonly', store => {
    store.openCursor().onsuccess = (e: any) => {
      const cursor = e.target.result
      if (cursor) {
        results[cursor.key as number] = cursor.value
        cursor.continue()
      }
    }
  }).then(() => {
    console.log('[db] getAllMappings done:', Object.keys(results).length, 'entries')
    return results
  })
}

export async function getGoogleToken(key: string): Promise<string | undefined> {
  console.log('[db] getGoogleToken:', key)
  return dbOp(TOKEN_STORE, 'readonly', s => s.get(key))
}

export async function saveGoogleToken(key: string, value: string): Promise<void> {
  console.log('[db] saveGoogleToken:', key)
  return dbOp(TOKEN_STORE, 'readwrite', s => s.put(value, key))
}

export async function deleteGoogleToken(key: string): Promise<void> {
  console.log('[db] deleteGoogleToken:', key)
  return dbOp(TOKEN_STORE, 'readwrite', s => s.delete(key))
}

const TOKEN_EXPIRY_KEY = 'access_token_expiry'

export async function saveGoogleTokenExpiry(timestamp: number): Promise<void> {
  console.log('[db] saveGoogleTokenExpiry:', timestamp)
  return dbOp(TOKEN_STORE, 'readwrite', s => s.put(timestamp, TOKEN_EXPIRY_KEY))
}

export async function getGoogleTokenExpiry(): Promise<number | undefined> {
  console.log('[db] getGoogleTokenExpiry')
  return dbOp(TOKEN_STORE, 'readonly', s => s.get(TOKEN_EXPIRY_KEY))
}

export async function deleteGoogleTokenExpiry(): Promise<void> {
  console.log('[db] deleteGoogleTokenExpiry')
  return dbOp(TOKEN_STORE, 'readwrite', s => s.delete(TOKEN_EXPIRY_KEY))
}

const SYNC_ERROR_KEY = 'google_sync_error'

/**
 * Persisted Google session error (e.g. a session invalidated on a previous
 * load). Cleared credentials alone are not acknowledgement — the error must
 * survive reloads until the user explicitly reconnects or dismisses it.
 */
export async function getGoogleSyncError(): Promise<string | undefined> {
  return dbOp(TOKEN_STORE, 'readonly', s => s.get(SYNC_ERROR_KEY))
}

export async function saveGoogleSyncError(message: string): Promise<void> {
  return dbOp(TOKEN_STORE, 'readwrite', s => s.put(message, SYNC_ERROR_KEY))
}

export async function deleteGoogleSyncError(): Promise<void> {
  return dbOp(TOKEN_STORE, 'readwrite', s => s.delete(SYNC_ERROR_KEY))
}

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
  const results = new Set<number>()
  return dbTx(TOKEN_STORE, 'readonly', store => {
    store.openCursor().onsuccess = (e: any) => {
      const cursor = e.target.result
      if (cursor) {
        if (typeof cursor.key === 'string' && cursor.key.startsWith(CANCELLED_PREFIX)) {
          const id = parseInt(cursor.key.slice(CANCELLED_PREFIX.length), 10)
          if (!isNaN(id)) results.add(id)
        }
        cursor.continue()
      }
    }
  }).then(() => {
    console.log('[db] getCancelledLessons done:', [...results])
    return results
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
  const results = new Set<number>()
  return dbTx(TOKEN_STORE, 'readonly', store => {
    store.openCursor().onsuccess = (e: any) => {
      const cursor = e.target.result
      if (cursor) {
        if (typeof cursor.key === 'string' && cursor.key.startsWith(UNSYNCED_PREFIX)) {
          const id = parseInt(cursor.key.slice(UNSYNCED_PREFIX.length), 10)
          if (!isNaN(id)) results.add(id)
        }
        cursor.continue()
      }
    }
  }).then(() => {
    console.log('[db] getUnsyncedLessons done:', [...results])
    return results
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
  const futureLessonIds = new Set<number>()
  for (const l of lessons) {
    if (l.past === 0 || l.past === false) {
      futureLessonIds.add(l.id)
    }
  }

  return dbTx(TOKEN_STORE, 'readwrite', store => {
    store.openCursor().onsuccess = (e: any) => {
      const cursor = e.target.result
      if (cursor) {
        const key = cursor.key
        if (typeof key === 'string' && (key.startsWith(CANCELLED_PREFIX) || key.startsWith(UNSYNCED_PREFIX))) {
          const id = parseInt(key.split('_').pop()!, 10)
          if (!isNaN(id) && !futureLessonIds.has(id)) {
            console.log('[db] deleting expired entry:', key)
            cursor.delete()
          }
        }
        cursor.continue()
      }
    }
  }).then(() => {
    console.log('[db] cleanupExpiredData done')
  })
}

export async function getAuthToken(): Promise<ArboxTokens | undefined> {
  console.log('[db] getAuthToken')
  return dbOp(AUTH_TOKEN_STORE, 'readonly', s => s.get(AUTH_TOKEN_KEY))
}

export async function saveAuthToken(tokens: ArboxTokens | null): Promise<void> {
  console.log('[db] saveAuthToken:', tokens ? 'present' : 'null')
  return dbOp(AUTH_TOKEN_STORE, 'readwrite', s => tokens ? s.put(tokens, AUTH_TOKEN_KEY) : s.delete(AUTH_TOKEN_KEY))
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
  return dbOp(AUTO_SIGNUP_STORE, 'readonly', s => s.getAll()).then(raw => (raw as any[]).map((l: any) => {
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

export async function saveAutoSignupLessons(entries: AutoSignupEntry[]): Promise<void> {
  console.log('[db] saveAutoSignupLessons:', entries.length, 'entries')
  return dbTx(AUTO_SIGNUP_STORE, 'readwrite', store => {
    for (const entry of entries) {
      store.put({ ...entry.lesson, membership_id: entry.membership_id, alarm_time: entry.alarm_time })
    }
  })
}

export async function saveAutoSignupLesson(entry: AutoSignupEntry): Promise<void> {
  console.log('[db] saveAutoSignupLesson:', entry.lesson.id, entry.lesson.date, entry.lesson.time)
  return dbOp(AUTO_SIGNUP_STORE, 'readwrite', s => s.put({ ...entry.lesson, membership_id: entry.membership_id, alarm_time: entry.alarm_time }))
}

export async function deleteAutoSignupLesson(lessonId: number): Promise<void> {
  console.log('[db] deleteAutoSignupLesson:', lessonId)
  return dbOp(AUTO_SIGNUP_STORE, 'readwrite', s => s.delete(lessonId))
}

export async function hasAutoSignupLesson(lessonId: number): Promise<boolean> {
  console.log('[db] hasAutoSignupLesson:', lessonId)
  return dbOp(AUTO_SIGNUP_STORE, 'readonly', s => s.get(lessonId)).then(r => !!r)
}

const ALARM_UUID_PREFIX = 'alarm_uuid_'

export function saveAlarmUuid(lessonId: number, uuid: string): void {
  try { localStorage.setItem(ALARM_UUID_PREFIX + lessonId, uuid) } catch (e) { console.warn('[syncStorage] Failed to save alarm UUID:', e) }
}

export function deleteAlarmUuid(lessonId: number): void {
  try { localStorage.removeItem(ALARM_UUID_PREFIX + lessonId) } catch (e) { console.warn('[syncStorage] Failed to delete alarm UUID:', e) }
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
  error?: string
  created_at: string
  lesson_date?: string
  lesson_time?: string
  lesson_end_time?: string
  location?: string
}

export async function getAutoSignupAttempts(): Promise<AutoSignupAttempt[]> {
  console.log('[db] getAutoSignupAttempts')
  return dbOp(AUTO_SIGNUP_ATTEMPTS_STORE, 'readonly', s => s.getAll()).then(r => (r || []) as AutoSignupAttempt[])
}

export async function saveAutoSignupAttempt(attempt: Omit<AutoSignupAttempt, 'id' | 'created_at'>): Promise<void> {
  console.log('[db] saveAutoSignupAttempt:', attempt.lesson_id, attempt.success)
  const entry: AutoSignupAttempt = {
    ...attempt,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  }
  return dbOp(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite', s => s.put(entry, entry.id))
}

export async function clearAutoSignupAttempts(): Promise<void> {
  console.log('[db] clearAutoSignupAttempts')
  return dbOp(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite', s => s.clear())
}

export async function cleanupExpiredAttempts(lessons: ArboxLesson[]): Promise<void> {
  console.log('[db] cleanupExpiredAttempts:', lessons.length, 'lessons')
  const futureLessonIds = new Set<number>()
  for (const l of lessons) {
    if (l.past === 0 || l.past === false) {
      futureLessonIds.add(l.id)
    }
  }

  return dbTx(AUTO_SIGNUP_ATTEMPTS_STORE, 'readwrite', store => {
    store.openCursor().onsuccess = (e: any) => {
      const cursor = e.target.result
      if (cursor) {
        const attempt = cursor.value as AutoSignupAttempt
        if (!futureLessonIds.has(attempt.lesson_id)) {
          cursor.delete()
        }
        cursor.continue()
      }
    }
  }).then(() => {
    console.log('[db] cleanupExpiredAttempts done')
  })
}

export async function getAutoSyncEnabled(): Promise<boolean> {
  // Unset means "never configured": auto-sync defaults to ON. Only an
  // explicit '0' (the user turned it off) keeps it disabled.
  return dbOp(SYNC_CONFIG_STORE, 'readonly', s => s.get(AUTO_SYNC_ENABLED_KEY)).then(r => (r === undefined ? true : r === '1'))
}

export async function saveAutoSyncEnabled(enabled: boolean): Promise<void> {
  return dbOp(SYNC_CONFIG_STORE, 'readwrite', s => s.put(enabled ? '1' : '0', AUTO_SYNC_ENABLED_KEY))
}

export async function deleteAutoSyncEnabled(): Promise<void> {
  return saveAutoSyncEnabled(false)
}

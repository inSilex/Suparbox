# Plan: Auto Google Calendar Sync on Background Lesson Signup

## Goal

When the service worker auto-signs up a user for a lesson (on push notification), if automatic Google calendar sync is enabled and connected, also sync that lesson to Google Calendar — using the same code path as the frontend.

---

## Current State

### Service Worker (`src/sw.ts`)
- Receives push notifications from alarm worker
- Reads auth token + auto-signup lessons from IndexedDB (`SuparboxSyncDB`)
- Calls Arbox API to sign up for each lesson past its alarm time
- Broadcasts results to open clients via `postMessage`

### Frontend Google Sync (`src/hooks/useSync.ts`, `src/services/calendarSyncService.ts`)
- Stores Google tokens + calendar ID in IndexedDB (`googleTokens` store)
- Stores `syncOnLaunch` flag in **localStorage** (`suparbox.syncOnLaunch`) — needs migration to IndexedDB
- Full reconciliation: iterates all future lessons, creates events for unmapped ones, deletes events for past lessons
- Triggered on app launch (if enabled) or manually by user

### Alarm Worker (`alarm-worker/src/index.ts`)
- Receives alarm setup requests with `subscription_json` and `booking_json`
- Stores in SQLite, fires push notifications via cron every 15 min
- **No changes** — lesson data already available to SW via IndexedDB

---

## Problem Analysis

1. Service worker cannot import modules (standalone ES2017+ script, no bundler) — can't `import` from frontend codebase
2. Google tokens are already in IndexedDB (`googleTokens` store) — **no migration needed** for access_token, refresh_token, arbox_calendar_id
3. `syncOnLaunch` flag is in localStorage — service worker cannot read localStorage. Must move to IndexedDB
4. Need shared logic — same calendar event creation code must work from both frontend and service worker

---

## Solution: Single Source of Truth

### File Structure Changes

| Action | File | Purpose |
|--------|------|---------|
| **New** | `src/services/calendarSyncUtils.ts` | Pure functions for Google Calendar API calls + IndexedDB mapping helpers — shared logic in one place |
| **Modify** | `src/services/syncStorage.ts` | Add `syncConfig` object store; add `getAutoSyncEnabled()` / `saveAutoSyncEnabled()` — move flag from localStorage to IndexedDB |
| **Modify** | `src/hooks/useSync.ts` | Replace inline Google API calls with imports from `calendarSyncUtils`; read/write syncOnLaunch via IndexedDB helpers; add one-time localStorage → IndexedDB migration |
| **Modify** | `src/services/calendarSyncService.ts` | Replace inline GoogleCalendarClient usage with imports from `calendarSyncUtils` |
| **Modify** | `src/sw.ts` | After successful signup: check syncConfig + googleTokens in IndexedDB, call calendar sync if enabled+connected (inlined since SW can't import) |

### Why One File for Shared Logic?

The service worker can't import modules (standalone compilation), so it will inline the same functions. But by keeping the "canonical" version in `calendarSyncUtils.ts`, we have one place to edit when Google API changes. Frontend imports from it; service worker copies the function bodies — acceptable for SW constraints.

---

## Detailed Implementation Steps

### Step 1: Create `src/services/calendarSyncUtils.ts`

Extract pure functions that work in both browser and service worker contexts:

```typescript
// calendarSyncUtils.ts

export interface GoogleCalendarEvent {
  id?: string
  status?: string
  summary: string
  description?: string
  start: { dateTime: string; timeZone?: string }
  end: { dateTime: string; timeZone?: string }
  extendedProperties?: { private?: { arbox_lesson_id?: string } }
}

export const ARBOX_CALENDAR_NAME = 'Arbox'

/** Create a Google Calendar event via fetch. Works in both browser and service worker. */
export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  lesson: {
    id: number
    box_categories?: { name?: string }
    coach?: { full_name?: string }
    locations_box?: { location?: string }
    date: string
    time: string
    end_time: string
  }
): Promise<string | null> {
  const eventData: GoogleCalendarEvent = {
    summary: `Arbox: ${lesson.box_categories?.name || 'Session'}`,
    description: `Coach: ${lesson.coach?.full_name || 'TBD'}\nLocation: ${lesson.locations_box?.location || 'TBD'}`,
    start: { dateTime: new Date(`${lesson.date} ${lesson.time}`).toISOString() },
    end: { dateTime: new Date(`${lesson.date} ${lesson.end_time}`).toISOString() },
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

  if (!res.ok) return null
  const data = await res.json()
  return data.id || null
}

/** Delete a Google Calendar event. Returns true on success or if already deleted. */
export async function deleteCalendarEventSilent(accessToken: string, calendarId: string, eventId: string): Promise<void> {
  try {
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok && !(res.status === 404)) throw new Error('Failed to delete Google Calendar event')
  } catch (e: any) {
    const isNotFound = e?.code === 404 ||
      e?.response?.error?.errors?.[0]?.reason === 'notFound' ||
      typeof e?.message === 'string' && /resource.*deleted/i.test(e.message)
    if (!isNotFound) throw e
  }
}

/** Save lesson-to-event mapping in IndexedDB. */
export async function saveLessonMapping(lessonId: number, eventId: string): Promise<void> {
  const db = await openDb('SuparboxSyncDB')
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessonMappings', 'readwrite')
    const store = tx.objectStore('lessonMappings')
    const req = store.put(eventId, lessonId)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

/** Delete lesson-to-event mapping in IndexedDB. */
export async function deleteLessonMapping(lessonId: number): Promise<void> {
  const db = await openDb('SuparboxSyncDB')
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessonMappings', 'readwrite')
    const store = tx.objectStore('lessonMappings')
    const req = store.delete(lessonId)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

/** Check if a lesson is already mapped to a Google Calendar event. */
export async function getLessonMapping(lessonId: number): Promise<string | undefined> {
  const db = await openDb('SuparboxSyncDB')
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessonMappings', 'readonly')
    const store = tx.objectStore('lessonMappings')
    const req = store.get(lessonId)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** Get all lesson-to-event mappings. */
export async function getAllLessonMappings(): Promise<Record<number, string>> {
  const db = await openDb('SuparboxSyncDB')
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessonMappings', 'readonly')
    const store = tx.objectStore('lessonMappings')
    const req = store.openCursor()
    const results: Record<number, string> = {}
    req.onsuccess = () => {
      const cursor = req.result
      if (cursor) {
        results[cursor.key as number] = cursor.value
        cursor.continue()
      } else {
        resolve(results)
      }
    }
    req.onerror = () => reject(req.error)
  })
}

/** Helper to open IndexedDB. */
function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 7)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('lessonMappings')) {
        db.createObjectStore('lessonMappings')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
```

### Step 2: Update `src/services/syncStorage.ts` — Add syncConfig Store

Add a new object store `syncConfig` and helper functions to move the flag from localStorage to IndexedDB:

**In `getDb()` onupgradeneeded block, add:**
```typescript
if (!db.objectStoreNames.contains(SYNC_CONFIG_STORE)) {
  console.log('[db] creating syncConfig store')
  db.createObjectStore(SYNC_CONFIG_STORE)
}
```

**Add at end of file:**
```typescript
const SYNC_CONFIG_STORE = 'syncConfig'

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
```

### Step 3: Update `src/hooks/useSync.ts` — Use Shared Logic + IndexedDB Flag

**Imports to add:**
```typescript
import { createCalendarEvent, saveLessonMapping, deleteLessonMapping, getAllLessonMappings, deleteCalendarEventSilent } from '../services/calendarSyncUtils'
import { getAutoSyncEnabled, saveAutoSyncEnabled } from '../services/syncStorage'
```

**In initial load useEffect — replace localStorage read with IndexedDB + migration:**
```typescript
useEffect(() => {
  let cancelled = false
  async function load() {
    try {
      const token = await getGoogleToken('access_token')
      if (token && !cancelled) setGoogleToken(token)
      const calId = await getCalendarId()
      if (calId && !cancelled) setArboxCalendarId(calId)

      // Load syncOnLaunch from IndexedDB, with localStorage fallback + migration
      let enabled = false
      try {
        enabled = await getAutoSyncEnabled()
      } catch {}

      // One-time migration: if not in IndexedDB but found in localStorage, migrate it
      if (!enabled) {
        try {
          const stored = localStorage.getItem('suparbox.syncOnLaunch')
          if (stored === '1') {
            await saveAutoSyncEnabled(true)
            localStorage.removeItem('suparbox.syncOnLaunch')
            enabled = true
          }
        } catch {}
      }

      if (!cancelled) setSyncOnLaunch(enabled)
    } catch {}
  }
  load()
  return () => { cancelled = true }
}, [])
```

**In `toggleSyncOnLaunch` — replace localStorage with IndexedDB:**
```typescript
const toggleSyncOnLaunch = useCallback(() => {
  setSyncOnLaunch(prev => {
    const newValue = !prev
    saveAutoSyncEnabled(newValue)  // ← IndexedDB instead of localStorage
    return newValue
  })
}, [])
```

**In `syncLesson` — replace inline Google API call with shared function:**
```typescript
// Replace:
//   const googleClient = new GoogleCalendarClient(googleToken)
//   const newEvent = await googleClient.insertEvent(eventData, calendarId)
// With:
const newEvent = await createCalendarEvent(googleToken, calendarId, lesson)
if (newEvent?.id) {
  await saveLessonMapping(lesson.id, newEvent.id)
}
```

**In `unsyncLesson` — replace inline delete with shared function:**
```typescript
// Replace:
//   const googleClient = new GoogleCalendarClient(googleToken)
//   await googleClient.deleteEvent(eventId, arboxCalendarId)
// With:
await deleteCalendarEventSilent(googleToken, arboxCalendarId, eventId)
```

**In `syncNow` / reconciliation — replace inline Google API calls with shared functions:**
- Replace `GoogleCalendarClient.insertEvent()` → `createCalendarEvent()`
- Replace `GoogleCalendarClient.deleteEvent()` → `deleteCalendarEventSilent()`
- Remove import of `GoogleCalendarClient` from this file

### Step 4: Update `src/services/calendarSyncService.ts` — Use Shared Functions

Replace its inline Google API calls with imports from `calendarSyncUtils`:

```typescript
// Replace:
import { GoogleCalendarClient, type GoogleCalendarEvent } from '../api/googleCalendar'
// With:
import { createCalendarEvent, saveLessonMapping, deleteLessonMapping, getAllLessonMappings, deleteCalendarEventSilent } from './calendarSyncUtils'
```

The `reconcileCalendar()` function becomes a thin orchestrator that calls these shared functions. Remove the `GoogleCalendarClient` dependency entirely.

### Step 5: Update Service Worker (`src/sw.ts`) — Calendar Sync on Successful Signup

After the successful signup block (around line 201), add calendar sync logic:

```typescript
if (success) {
  await removeAutoSignupLesson(scheduleId)
  await saveAutoSignupAttempt({ ... })
  
  // === Calendar Sync (if auto-sync enabled and connected) ===
  try {
    const db = await openDb()
    
    // Check sync config from IndexedDB
    const syncConfigOk = await new Promise<boolean>((resolve) => {
      const tx = db.transaction('syncConfig', 'readonly')
      const store = tx.objectStore('syncConfig')
      const req = store.get('auto_sync_enabled')
      req.onsuccess = () => resolve(req.result === '1')
      req.onerror = () => resolve(false)
    })
    
    if (syncConfigOk) {
      // Read Google tokens + calendar ID from IndexedDB
      const [googleToken, calendarId] = await Promise.all([
        new Promise<string | null>(resolve => {
          const tx = db.transaction('googleTokens', 'readonly')
          const req = tx.objectStore('googleTokens').get('access_token')
          req.onsuccess = () => resolve(req.result || null)
          req.onerror = () => resolve(null)
        }),
        new Promise<string | null>(resolve => {
          const tx = db.transaction('googleTokens', 'readonly')
          const req = tx.objectStore('googleTokens').get('arbox_calendar_id')
          req.onsuccess = () => resolve(req.result || null)
          req.onerror = () => resolve(null)
        })
      ])
      
      if (googleToken && calendarId) {
        // Check if already mapped (prevent duplicates from frontend sync)
        const existingMapping = await new Promise<string | undefined>(resolve => {
          const tx = db.transaction('lessonMappings', 'readonly')
          const req = tx.objectStore('lessonMappings').get(scheduleId)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => resolve(undefined)
        })
        
        if (!existingMapping) {
          // Create Google Calendar event (same logic as calendarSyncUtils.ts createCalendarEvent)
          const lessonData = {
            id: scheduleId,
            box_categories: lesson.box_categories,
            coach: lesson.coach,
            locations_box: lesson.locations_box,
            date: lesson.date,
            time: lesson.time,
            end_time: lesson.end_time || '',
          }
          
          const eventData = {
            summary: `Arbox: ${lessonData.box_categories?.name || 'Session'}`,
            description: `Coach: ${lessonData.coach?.full_name || 'TBD'}\nLocation: ${lessonData.locations_box?.location || 'TBD'}`,
            start: { dateTime: new Date(`${lessonData.date} ${lessonData.time}`).toISOString() },
            end: { dateTime: new Date(`${lessonData.date} ${lessonData.end_time}`).toISOString() },
            extendedProperties: { private: { arbox_lesson_id: String(lessonData.id) } },
          }
          
          const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${googleToken}`,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(eventData),
          })
          
          if (res.ok) {
            const data = await res.json()
            if (data.id) {
              // Save mapping to prevent duplicates from frontend periodic sync
              const tx2 = db.transaction('lessonMappings', 'readwrite')
              tx2.objectStore('lessonMappings').put(data.id, scheduleId)
              console.log('[sw] synced lesson', scheduleId, 'to Google Calendar event', data.id)
            }
          } else {
            console.warn('[sw] failed to sync lesson', scheduleId, 'to Google Calendar:', res.status)
          }
        }
      }
    }
  } catch (e) {
    console.log('[sw] calendar sync error:', e)
  }
  
  // ... rest of success block (broadcastToClients, showNotification)
}
```

---

## Data Flow After Changes

```
User toggles auto-signup → Frontend saves lesson to IndexedDB + sets up alarm
                           ↓
Service Worker receives push notification
                           ↓
Reads all pending lessons from IndexedDB (autoSignupLessons store)
                           ↓
For each lesson past alarm_time: attempts Arbox API signup
                           ↓
On success:
  → Removes lesson entry, saves attempt record
  → Checks syncConfig.auto_sync_enabled + googleTokens in IndexedDB
  → If enabled AND connected:
      - Creates Google Calendar event via fetch (same logic as frontend)
      - Saves mapping to lessonMappings store
  → Shows notification, broadcasts to clients
                           ↓
Frontend's periodic reconciliation runs later:
  → Skips already-mapped lessons (mapping check prevents duplicates)
  → Syncs any remaining unmapped future lessons
```

---

## Edge Cases & Considerations

| Concern | Handling |
|---------|----------|
| **Token expiration** | SW uses existing access token. If expired, next main-thread periodic sync catches up (existing behavior). No refresh logic added — out of scope. |
| **Race conditions** | Frontend's periodic reconciliation runs every time bookings load. The mapping check (`getLessonMapping`) prevents duplicate events. |
| **Service worker offline** | Calendar API calls from SW may fail if network is down. Retried on next push notification or caught by frontend sync. |
| **DB version** | Already at v7 in both `syncStorage.ts` and `sw.ts`. New store (`syncConfig`) added via existing upgrade path — no version bump needed. |
| **Error handling** | Calendar sync failures from SW are logged but don't block the signup flow. User sees success notification regardless. |
| **No alarm worker changes** | Lesson data already stored in `autoSignupLessons` by frontend before alarm setup. SW reads it directly — no need to modify push payload or alarm worker. |

---

## Execution Order

1. **Create** `src/services/calendarSyncUtils.ts` with all shared functions
2. **Update** `src/services/syncStorage.ts` — add syncConfig store + helpers
3. **Update** `src/hooks/useSync.ts` — import from calendarSyncUtils, use IndexedDB for syncOnLaunch, add localStorage migration
4. **Update** `src/services/calendarSyncService.ts` — replace inline Google API calls with imports from calendarSyncUtils
5. **Update** `src/sw.ts` — add calendar sync after successful signup (inlined logic)

---

## Files Changed Summary

| File | Lines Added/Removed | Key Changes |
|------|---------------------|-------------|
| `src/services/calendarSyncUtils.ts` | NEW (~100 lines) | Pure functions: createCalendarEvent, deleteCalendarEventSilent, save/delete/getLessonMapping, getAllLessonMappings |
| `src/services/syncStorage.ts` | +45 lines | syncConfig store, getAutoSyncEnabled, saveAutoSyncEnabled, deleteAutoSyncEnabled |
| `src/hooks/useSync.ts` | ~30 changes | Import from calendarSyncUtils, replace localStorage → IndexedDB for syncOnLaunch, add migration, replace inline Google API calls |
| `src/services/calendarSyncService.ts` | ~15 changes | Replace GoogleCalendarClient import with calendarSyncUtils imports |
| `src/sw.ts` | +60 lines added | Calendar sync block after successful signup (inlined) |

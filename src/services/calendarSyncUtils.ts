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
): Promise<string> {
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

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const e = new Error(err?.error?.message || `Google Calendar API error: ${res.status}`) as Error & { response?: any; code?: number }
    e.response = err
    e.code = res.status
    throw e
  }
  const data = await res.json()
  if (!data.id) throw new Error('Google Calendar event creation returned no ID')
  return data.id
}

/** Delete a Google Calendar event. Throws only on non-not-found errors. */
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
    const req = indexedDB.open(name, 8)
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

export const ARBOX_CALENDAR_NAME = 'Arbox'

// Re-export IndexedDB helpers from syncStorage to avoid duplication
export { saveMapping as saveLessonMapping, deleteMapping as deleteLessonMapping, getAllMappings as getAllLessonMappings, getMapping } from './syncStorage'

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
  const eventData = {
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

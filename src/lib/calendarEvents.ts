/**
 * Shared Google Calendar event CRUD utilities.
 * Used by both browser hooks (via calendarSyncService) and the service worker.
 */

import { ARBOX_CALENDAR_NAME } from '../api/googleCalendar'

export const CALENDAR_NAME = ARBOX_CALENDAR_NAME

export interface CalendarEventInput {
  id: number
  box_categories?: { name?: string }
  coach?: { full_name?: string }
  locations_box?: { location?: string }
  date: string
  time: string
  end_time?: string
}

/** Build a Google Calendar event payload from an Arbox lesson. */
export function buildCalendarEvent(lesson: CalendarEventInput): Record<string, unknown> {
  const endTime = lesson.end_time || lesson.time
  return {
    summary: `Arbox: ${lesson.box_categories?.name || 'Session'}`,
    description: `Coach: ${lesson.coach?.full_name || 'TBD'}\nLocation: ${lesson.locations_box?.location || 'TBD'}`,
    start: { dateTime: new Date(`${lesson.date} ${lesson.time}`).toISOString() },
    end: { dateTime: new Date(`${lesson.date} ${endTime}`).toISOString() },
    extendedProperties: { private: { arbox_lesson_id: String(lesson.id) } },
  }
}

/** Create a Google Calendar event via fetch. Works in both browser and service worker. */
export async function createCalendarEventRaw(
  accessToken: string,
  calendarId: string,
  lesson: CalendarEventInput
): Promise<string> {
  const eventData = buildCalendarEvent(lesson)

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
export async function deleteCalendarEventRaw(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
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

/** Check if an error is a Google auth/permission error. */
export function isGoogleAuthError(error: any): boolean {
  return (
    error?.code === 401 ||
    error?.response?.error?.errors?.[0]?.reason === 'authError' ||
    error?.message?.includes('401') ||
    error?.response?.error?.code === 401
  )
}

/** Check if an error is a Google "not found" error. */
export function isGoogleNotFoundError(error: any): boolean {
  return (
    error?.response?.error?.errors?.[0]?.reason === 'notFound' ||
    error?.code === 404
  )
}

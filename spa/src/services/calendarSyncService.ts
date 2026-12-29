import { createCalendarEvent, saveLessonMapping, deleteLessonMapping, getAllLessonMappings, deleteCalendarEventSilent } from './calendarSyncUtils'
import type { ArboxLesson } from '../api/arbox'
import { getCancelledLessons, getUnsyncedLessons, unmarkLessonUnsynced, cleanupExpiredData } from './syncStorage'

export interface CalendarReconcileResult {
  /** Every future lesson that is synced — already mapped OR newly created. */
  syncedIds: Set<number>
  /** Lessons that got a NEW Google Calendar event created in THIS run. */
  createdIds: Set<number>
}

export async function reconcileCalendar(
  lessons: ArboxLesson[],
  accessToken: string,
  calendarId: string,
  forceSyncIds?: Set<number>
): Promise<CalendarReconcileResult> {
  console.log('[sync] reconcileCalendar start:', { lessonCount: lessons.length })
  const synced = new Set<number>()
  const created = new Set<number>()
  
  try {
    const currentMappings = await getAllLessonMappings()
    console.log('[sync] mappings loaded:', Object.keys(currentMappings).length)
    
    const cancelledIds = await getCancelledLessons()
    console.log('[sync] cancelled IDs:', [...cancelledIds])

    const unsyncedIds = await getUnsyncedLessons()
    console.log('[sync] unsynced IDs:', [...unsyncedIds])

    const futureLessons = lessons.filter(l => l.past === 0 || l.past === false)
    const pastLessons = lessons.filter(l => l.past === 1 || l.past === true)
    console.log('[sync] total:', lessons.length, 'future:', futureLessons.length, 'past:', pastLessons.length)
    if (lessons.length > 0) {
      console.log('[sync] lesson IDs and past flags:', lessons.map(l => ({ id: l.id, past: l.past })))
    }

    const failedCount: number[] = []

    // Clean up stale unsynced flags for lessons no longer in active bookings
    const currentLessonIds = new Set(lessons.map(l => l.id))
    for (const unsyncedId of unsyncedIds) {
      if (!currentLessonIds.has(unsyncedId)) {
        console.log('[sync] cleaning up stale unsynced flag for lesson', unsyncedId, '(no longer in bookings)')
        await unmarkLessonUnsynced(unsyncedId)
      }
    }

    for (const l of futureLessons) {
      const existingEventId = currentMappings[l.id]
      console.log('[sync] lesson', l.id, 'existing:', !!existingEventId, 'cancelled:', cancelledIds.has(l.id), 'unsynced:', unsyncedIds.has(l.id))

      try {
        if (existingEventId) {
          synced.add(l.id)
          continue
        }

        if (cancelledIds.has(l.id) && !(forceSyncIds?.has(l.id))) {
          console.log('[sync] skipping cancelled lesson', l.id)
          continue
        }

        if (unsyncedIds.has(l.id)) {
          console.log('[sync] skipping unsynced lesson', l.id, '(user explicitly unsynced)')
          continue
        }

        console.log('[sync] creating event for lesson', l.id, 'date:', l.date, 'time:', l.time)
        const newEventId = await createCalendarEvent(accessToken, calendarId, l as any)
        await saveLessonMapping(l.id, newEventId)
        synced.add(l.id)
        created.add(l.id)
        console.log('[sync] inserted event:', newEventId)
      } catch (e: any) {
        const isAuthError = e?.code === 401 || e?.response?.error?.errors?.[0]?.reason === 'authError'
        if (isAuthError) throw e
        console.error(`[sync] Failed to sync lesson ${l.id}:`, e)
        failedCount.push(l.id)
      }
    }

    if (futureLessons.length === 0 && lessons.length > 0) {
      console.log('[sync] WARNING: no future lessons found. Sample lesson:', JSON.stringify(lessons[0]))
    }

    const pastIds = new Set(pastLessons.map(l => l.id))
    
    for (const [arboxIdStr, eventId] of Object.entries(currentMappings)) {
      const aid = Number(arboxIdStr)
      
      if (!eventId || typeof eventId !== 'string') continue
      
      if (pastIds.has(aid)) {
        console.log('[sync] deleting past lesson event', aid, eventId)
        try {
          await deleteCalendarEventSilent(accessToken, calendarId, eventId)
        } catch (e: any) {
          console.warn(`[sync] Failed to delete Google event for past lesson ${aid}:`, e)
        }
        await deleteLessonMapping(aid)
      }
    }

    await cleanupExpiredData(lessons)

    if (failedCount.length > 0) {
      console.warn(`[sync] Failed to sync ${failedCount.length} of ${futureLessons.length} lesson(s):`, failedCount)
    }

    console.log('[sync] done, synced:', [...synced])
  } catch (e: any) {
    const isAuthError = e?.code === 401 || e?.response?.error?.errors?.[0]?.reason === 'authError'
    if (isAuthError) throw e
    console.error('[sync] reconcileCalendar error:', e)
    return { syncedIds: new Set(), createdIds: new Set() }
  }

  return { syncedIds: synced, createdIds: created }
}

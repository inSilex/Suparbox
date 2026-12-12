import { useState, useCallback, useEffect } from 'react'
import type { ArboxLesson, ArboxClient } from '../api/arbox'
import { getAllMappings, deleteMapping, unmarkLessonUnsynced } from '../services/syncStorage'

const SYNCED_KEY = '_synced_lesson_ids'

function parseSyncedIds(value: string | null): Set<number> {
  if (!value) return new Set()
  try {
    return new Set(JSON.parse(value).filter((id: number) => typeof id === 'number'))
  } catch {
    return new Set()
  }
}

function saveSyncedIds(ids: Set<number>): void {
  try {
    localStorage.setItem(SYNCED_KEY, JSON.stringify([...ids]))
  } catch (e) {
    console.warn('[useBookings] Failed to save synced IDs:', e)
  }
}

export function useBookings(client: ArboxClient | null) {
  const [userClasses, setUserClasses] = useState<ArboxLesson[]>([])
  const [userClassesLoaded, setUserClassesLoaded] = useState(false)
  const [bookingBusy, setBookingBusy] = useState<Record<number, boolean>>({})
  const [syncedLessonIds, setSyncedLessonIds] = useState<Set<number>>(() => {
    try {
      return parseSyncedIds(localStorage.getItem(SYNCED_KEY))
    } catch {
      return new Set()
    }
  })

  useEffect(() => {
    let cancelled = false
    async function loadMappings() {
      try {
        const mappings = await getAllMappings()
        if (!cancelled) {
          setSyncedLessonIds(prev => {
            const next = new Set([...prev, ...Object.keys(mappings).map(Number)])
            saveSyncedIds(next)
            return next
          })
        }
      } catch (e) {
        console.warn('[useBookings] Failed to load sync mappings:', e)
      }
    }
    loadMappings()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const now = Date.now()
    setSyncedLessonIds(prev => {
      const futureIds = new Set<number>()
      for (const l of userClasses) {
        const lessonTime = new Date(`${l.date} ${l.time}`).getTime()
        if (lessonTime > now && (l.past === 0 || l.past === false)) {
          futureIds.add(l.id)
        }
      }
      const next = new Set([...prev].filter(id => futureIds.has(id)))
      if (next.size !== prev.size) {
        saveSyncedIds(next)
      }
      return next
    })
  }, [userClasses])

  const fetchUserClasses = useCallback(async (id: number): Promise<ArboxLesson[]> => {
    if (!client) return []
    try {
      const now = new Date().toISOString().split('T')[0]
      
      const res = await client.getUserClasses({
        date: now,
        locations_box_id: null,
        direction: 'both',
        boxes_id: id
      })

      setUserClasses(res.data ?? [])
      setUserClassesLoaded(true)
      return res.data ?? []
    } catch (e) {
      console.error('Failed to fetch user classes', e)
      return []
    }
  }, [client])

  // Single implementation of "leave a lesson", used by both the weekly
  // schedule view and the bookings view. Takes the whole lesson so the
  // schedule-user id extraction lives in exactly one place.
  const unsubscribeFromLesson = useCallback(async (lesson: ArboxLesson): Promise<void> => {
    if (!client) return
    // Real API semantics: user_booked is the schedule-user id when booked, 0 otherwise
    const scheduleUserId = typeof lesson.user_booked === 'number' ? lesson.user_booked : null
    if (!scheduleUserId) return

    try {
      await client.unsubscribeFromLesson({ schedule_user_id: scheduleUserId, schedule_id: lesson.id })
    } catch (e) {
      // Rethrow so callers surface the failure (error toast) — never resolve
      // on failure, or the UI shows a false "Left …" confirmation.
      console.warn('[useBookings] Failed to leave lesson:', e)
      throw e
    }

    // Clean up sync state when leaving a lesson (best-effort)
    try {
      await deleteMapping(lesson.id)
      await unmarkLessonUnsynced(lesson.id)
    } catch (e) {
      console.warn('[useBookings] Failed to clean up sync state:', e)
    }

    // Remove from synced set if present
    setSyncedLessonIds(prev => {
      const next = new Set(prev)
      next.delete(lesson.id)
      return next
    })
  }, [client])

  return {
    userClasses,
    setUserClasses,
    userClassesLoaded,
    setUserClassesLoaded,
    bookingBusy,
    setBookingBusy,
    syncedLessonIds,
    setSyncedLessonIds,
    fetchUserClasses,
    unsubscribeFromLesson
  }
}

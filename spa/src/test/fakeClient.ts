// A fake Arbox client for component state-matrix tests.
// Unlike the mock server, it can be driven into ANY server reply on demand
// (errors, empty payloads, etc.) via vi.fn overrides.
import { vi } from 'vitest'
import type { ArboxLesson } from '../api/types'

/** Build an error object shaped like the one spa/src/api/arbox.ts throws. */
export function apiError(status: number, message: string | Array<{ message: string }>) {
  const msg = typeof message === 'string' ? [{ message }] : message
  return {
    status,
    url: 'https://mock.local/api/v2/test',
    bodyText: JSON.stringify({ error: { messageToUser: msg } }),
  }
}

/**
 * In-memory fake with mutable lesson state, mirroring the real API semantics:
 * user_booked is the schedule-user id when booked (0 otherwise),
 * user_in_standby is the standby entry id when on standby (0 otherwise).
 */
export class FakeArbox {
  lessons: ArboxLesson[]

  constructor(lessons: ArboxLesson[] = []) {
    this.lessons = lessons.map((l) => ({ ...l }))
  }

  private find(scheduleId: number): ArboxLesson {
    const l = this.lessons.find((x) => x.id === scheduleId)
    if (!l) throw apiError(404, 'Lesson not found.')
    return l
  }

  scheduleBetweenDates = vi.fn(async ({ from, to }: { from: string; to: string }) => {
    const fromKey = from.slice(0, 10)
    const toKey = to.slice(0, 10)
    return { data: this.lessons.filter((l) => l.date >= fromKey && l.date <= toKey) }
  })

  scheduleWeekly = vi.fn(async () => [] as ArboxLesson[])

  getUserClasses = vi.fn(async () => ({
    data: this.lessons.filter((l) => l.user_booked !== 0),
  }))

  subscribeToLesson = vi.fn(async ({ schedule_id }: { schedule_id: number }) => {
    const l = this.find(schedule_id)
    if (l.user_booked !== 0) throw apiError(400, 'You are already booked to this lesson.')
    if ((l.free ?? 0) <= 0) throw apiError(400, 'This class is full. Join the standby list instead.')
    l.user_booked = 500000 + l.id
    l.registered = Math.min(l.max_users ?? Infinity, (l.registered ?? 0) + 1)
    l.free = Math.max(0, (l.free ?? 0) - 1)
    return { data: { id: l.user_booked, schedule_id: l.id } }
  })

  unsubscribeFromLesson = vi.fn(async ({ schedule_id }: { schedule_user_id: number; schedule_id: number }) => {
    const l = this.find(schedule_id)
    l.user_booked = 0
    l.registered = Math.max(0, (l.registered ?? 0) - 1)
    l.free = (l.free ?? 0) + 1
    return { data: { id: null } }
  })

  joinStandby = vi.fn(async ({ schedule_id }: { schedule_id: number }) => {
    const l = this.find(schedule_id)
    if (l.user_in_standby === 0) {
      l.user_in_standby = 600000 + l.id
      l.stand_by_position = (l.schedule_stand_by?.length ?? 0) + 1
      l.schedule_stand_by = [
        ...(l.schedule_stand_by ?? []),
        { id: l.user_in_standby, first_name: 'Maya', last_name: 'Cohen' },
      ]
    }
    return { data: { schedule_id: l.id } }
  })

  leaveStandby = vi.fn(async ({ schedule_stand_by_id }: { schedule_stand_by_id: number }) => {
    const l = this.lessons.find(
      (x) => x.user_in_standby !== 0 && (x.schedule_stand_by ?? []).some((s: any) => s.id === schedule_stand_by_id)
    )
    if (l) {
      l.user_in_standby = 0
      l.stand_by_position = null
      l.schedule_stand_by = (l.schedule_stand_by ?? []).filter((s: any) => s.id !== schedule_stand_by_id)
    }
    return { data: { id: schedule_stand_by_id } }
  })

  inviteFriend = vi.fn(async () => 'ok')
  dismissFeedItem = vi.fn(async () => 1)
  feed = vi.fn(async () => ({ boxMessage: [], topPriority: { items: [] } }))
  translations = vi.fn(async () => ({ hash: 'test', default: {} }))
  logout = vi.fn(async () => undefined)
}
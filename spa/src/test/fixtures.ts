// Canned lesson fixtures for component state-matrix tests.
// Each helper produces a lesson in one specific UI state.
import type { ArboxLesson } from '../api/types'

function dateOffset(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function makeLesson(overrides: Partial<ArboxLesson> = {}): ArboxLesson {
  return {
    id: 1001,
    date: dateOffset(0), // today — always inside the current week grid
    time: '18:00',
    end_time: '19:00',
    date_time: null,
    day_of_week: null,
    coach_fk: 1,
    second_coach_fk: null,
    box_fk: 1,
    locations_box_fk: 1,
    max_users: 10,
    has_spots: 1,
    enable_registration_time: 24,
    status: 'active',
    past: 0,
    user_booked: 0,
    user_in_standby: 0,
    stand_by_position: null,
    registered: 3,
    free: 7,
    booked_users: [],
    schedule_stand_by: [],
    coach: { id: 1, full_name: 'Dan Levi', first_name: 'Dan', last_name: 'Levi' },
    second_coach: null,
    box_categories: { name: 'Boxing' },
    locations_box: { id: 1, location: 'Downtown' },
    series: null,
    ...overrides,
  }
}

/** Open lesson with free spots — shows the Join button. */
export const joinable = (o: Partial<ArboxLesson> = {}) =>
  makeLesson({ id: 1001, box_categories: { name: 'Joinable Class' }, ...o })

/** Full lesson, not booked — shows the Waitlist button. */
export const full = (o: Partial<ArboxLesson> = {}) =>
  makeLesson({ id: 1002, box_categories: { name: 'Full Class' }, registered: 10, free: 0, ...o })

/** Booked lesson — shows Leave (+ Invite when friends exist). user_booked holds the schedule-user id, like the real API. */
export const booked = (o: Partial<ArboxLesson> = {}) =>
  makeLesson({ id: 1003, box_categories: { name: 'Booked Class' }, user_booked: 501003, registered: 4, free: 6, ...o })

/** Lesson the user is already on the standby list for. */
export const onStandby = (o: Partial<ArboxLesson> = {}) =>
  makeLesson({
    id: 1004,
    box_categories: { name: 'Standby Class' },
    registered: 10,
    free: 0,
    user_in_standby: 601004,
    stand_by_position: 2,
    schedule_stand_by: [{ id: 601004, first_name: 'Maya', last_name: 'Cohen' }],
    ...o,
  })

/** Past lesson — renders without action buttons. */
export const past = (o: Partial<ArboxLesson> = {}) =>
  makeLesson({ id: 1005, box_categories: { name: 'Past Class' }, past: 1, ...o })

/** True when an ISO date (YYYY-MM-DD) falls inside the current Sunday-start week grid. */
function withinCurrentWeek(iso: string): boolean {
  const d = new Date(`${iso}T00:00:00`)
  const today = new Date()
  const sunday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay())
  const end = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 6)
  return d >= sunday && d <= end
}

/**
 * Registration window closed (opens only 1h before class) — shows Locked + Auto button.
 * Uses tomorrow when that still lands inside the current week grid; on the last day of
 * the week (Saturday) tomorrow would fall outside the grid, so it falls back to late
 * today (23:59), which keeps the 1h window closed for essentially the whole day.
 */
export const locked = (o: Partial<ArboxLesson> = {}) => {
  const tomorrow = dateOffset(1)
  const withinWeek = withinCurrentWeek(tomorrow)
  return makeLesson({
    id: 1006,
    box_categories: { name: 'Locked Class' },
    enable_registration_time: 1,
    date: withinWeek ? tomorrow : dateOffset(0),
    time: withinWeek ? '18:00' : '23:59',
    ...o,
  })
}
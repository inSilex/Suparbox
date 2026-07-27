import type { ArboxLesson } from '../api/arbox'

export function coachFullName(l: ArboxLesson): string {
  const v = l.coach?.full_name
  if (typeof v === 'string' && v.trim()) return v.trim()
  if (l.coach?.first_name || l.coach?.last_name) return `${l.coach?.first_name ?? ''} ${l.coach?.last_name ?? ''}`.trim()
  if (typeof l.coach_fk === 'number') return `Coach #${l.coach_fk}`
  return 'Instructor'
}

export function boxLabel(l: ArboxLesson): string {
  const name = l.box_categories?.name
  if (typeof name === 'string' && name.trim()) return name.trim()
  return 'Club'
}

export function bookingsLabel(l: ArboxLesson): string {
  const registered = typeof l.registered === 'number' ? l.registered : null
  const max = typeof l.max_users === 'number' ? l.max_users : null
  return registered === null ? '—' : (max !== null ? `${registered} / ${max}` : String(registered))
}

export function waitlistLabel(l: ArboxLesson): string | null {
  const standbyCount = Array.isArray(l.schedule_stand_by) ? l.schedule_stand_by.length : 0
  return standbyCount > 0 ? `+${standbyCount} waiting` : null
}

export function isLessonPast(l: ArboxLesson): boolean {
  return l.past === true || l.past === 1
}

export function isRegistrationEnabled(lesson: ArboxLesson): boolean {
  if (!lesson.enable_registration_time) return true
  const lessonDate = lesson.date // YYYY-MM-DD
  const lessonTime = lesson.time // HH:mm:ss
  const lessonDateTime = new Date(`${lessonDate}T${lessonTime}`)
  const now = new Date()
  const diffHours = (lessonDateTime.getTime() - now.getTime()) / (1000 * 60 * 60)
  return diffHours <= lesson.enable_registration_time
}

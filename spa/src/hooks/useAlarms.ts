import type { ArboxLesson } from '../api/arbox'
import type { AlarmRequest } from '@shared/alarm'

const ALARM_WORKER_URL = import.meta.env.VITE_ALARM_WORKER_URL || ''

export async function setupAlarm(lesson: ArboxLesson, membershipUserId: number, subscriptionJson?: Record<string, unknown>): Promise<{ success: boolean; uuid?: string; alarm_time?: string }> {
  if (!ALARM_WORKER_URL) return { success: false }

  let alarmTime: string
  if (typeof lesson.enable_registration_time === 'number' && lesson.enable_registration_time > 0) {
    const lessonDateTime = new Date(`${lesson.date}T${lesson.time}`)
    const alarmDateTime = new Date(lessonDateTime.getTime() - lesson.enable_registration_time * 60 * 60 * 1000)
    alarmTime = alarmDateTime.toISOString()
  } else {
    alarmTime = new Date().toISOString()
  }

  const subJson = JSON.stringify(subscriptionJson ?? {})
  const bookingJson = JSON.stringify({
    lesson_id: lesson.id,
    lesson_title: lesson.box_categories?.name ?? 'Club',
    instructor_name: lesson.coach?.full_name ?? null,
    membership_user_id: membershipUserId,
  })

  const body: AlarmRequest = { alarm_time: alarmTime, subscription_json: subJson, booking_json: bookingJson }

  try {
    const res = await fetch(ALARM_WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) return { success: false }
    const data = await res.json()
    return { success: true, uuid: data.uuid, alarm_time: alarmTime }
  } catch (e) {
    console.error('[useAlarms] Failed to setup alarm:', e)
    return { success: false }
  }
}

export async function deleteAlarm(uuid: string): Promise<boolean> {
  if (!ALARM_WORKER_URL || !uuid) return false

  try {
    const res = await fetch(`${ALARM_WORKER_URL}?uuid=${encodeURIComponent(uuid)}`, { method: 'DELETE' })
    return res.ok
  } catch (e) {
    console.error('[useAlarms] Failed to delete alarm:', e)
    return false
  }
}

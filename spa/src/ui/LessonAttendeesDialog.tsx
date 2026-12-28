import { useEffect } from 'react'
import type { ArboxLesson } from '../api/arbox'
import modalStyles from '../styles/modal.module.css'

/**
 * Static list of the people registered to a lesson, opened by clicking the
 * occupancy (e.g. "8 / 12" + friend avatars) on the schedule or bookings
 * page. Purely presentational: it renders `lesson.booked_users` as-is.
 */
export function LessonAttendeesDialog(props: {
  lesson: ArboxLesson | null
  onClose: () => void
}) {
  const { lesson, onClose } = props

  useEffect(() => {
    if (!lesson) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lesson, onClose])

  if (!lesson) return null

  const users = lesson.booked_users ?? []

  return (
    <div className={modalStyles.inviteModalOverlay} onClick={onClose}>
      <div
        className={modalStyles.inviteModalInner}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendees-dialog-title"
      >
        <div className={modalStyles.inviteModalHeader}>
          <h3 id="attendees-dialog-title" className={modalStyles.inviteModalTitle}>Registered</h3>
          <button className={modalStyles.inviteModalClose} onClick={onClose} aria-label="Close">✕</button>
        </div>
        {users.length === 0 ? (
          <p className={modalStyles.inviteModalSubtitle}>No one is registered yet.</p>
        ) : (
          <ul className={modalStyles.attendeeList}>
            {users.map((u) => (
              <li key={u.id} className={modalStyles.attendeeRow}>
                {u.image ? (
                  <img src={u.image} alt="" className={modalStyles.attendeeAvatar} />
                ) : (
                  <div className={modalStyles.attendeeAvatarFallback}>
                    {(u.first_name?.[0] ?? '') + (u.last_name?.[0] ?? '')}
                  </div>
                )}
                <span className={modalStyles.attendeeName}>
                  {u.full_name || `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
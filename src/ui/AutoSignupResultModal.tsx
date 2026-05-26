import type { AutoSignupAttempt } from '../services/syncStorage'
import modalStyles from '../styles/modal.module.css'

interface AutoSignupResultModalProps {
  attempts: AutoSignupAttempt[]
  onClose: () => void
}

function formatLessonDateTime(date?: string, time?: string, endTime?: string): string | null {
  if (!date || !time) return null
  const dateObj = new Date(`${date}T${time}`)
  if (isNaN(dateObj.getTime())) return null
  const dayStr = dateObj.toLocaleDateString(undefined, { weekday: 'short' })
  const timeStr = time.slice(0, 5)
  const endStr = endTime ? `–${endTime.slice(0, 5)}` : ''
  return `${dayStr} · ${timeStr}${endStr}`
}

export function AutoSignupResultModal({ attempts, onClose }: AutoSignupResultModalProps) {
  const failureCount = attempts.filter(a => !a.success).length

  return (
    <div className={modalStyles.errorModalOverlay} onClick={onClose}>
      <div className={modalStyles.errorModalInner} onClick={e => e.stopPropagation()}>
        <div className={modalStyles.errorModalHeader}>
          {failureCount > 0 ? (
            <>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="15" y1="9" x2="9" y2="15"/>
                <line x1="9" y1="9" x2="15" y2="15"/>
              </svg>
            </>
          ) : (
            <>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="9 12 11 14 15 10"/>
              </svg>
            </>
          )}
          <h3 className={modalStyles.errorModalTitle}>Auto Signup Results</h3>
        </div>

        {attempts.map((attempt, index) => (
          <div key={attempt.id} style={{ marginBottom: index < attempts.length - 1 ? 8 : 0 }}>
            <div className={modalStyles.errorModalLessonCard}>
              <div className={modalStyles.errorModalLessonName}>{attempt.lesson_title || 'Lesson'}</div>
              {formatLessonDateTime(attempt.lesson_date, attempt.lesson_time, attempt.lesson_end_time) && (
                <div style={{ fontSize: 13, color: '#888', marginBottom: 4 }}>
                  {formatLessonDateTime(attempt.lesson_date, attempt.lesson_time, attempt.lesson_end_time)}
                </div>
              )}
              {attempt.location && (
                <div style={{ fontSize: 13, color: '#888', marginBottom: attempt.success ? undefined : 4 }}>
                  📍 {attempt.location}
                </div>
              )}
              <div className={`${modalStyles.errorModalLessonTime} ${attempt.success ? '' : modalStyles.errorModalRawError}`} style={{ 
                background: attempt.success ? 'transparent' : undefined,
                border: attempt.success ? undefined : '1px solid rgba(239, 68, 68, 0.2)',
                borderRadius: 6,
                padding: attempt.success ? undefined : '8px 12px',
                marginBottom: attempt.success ? undefined : 16,
              }}>
                {attempt.success ? (
                  <span style={{ color: '#22c55e', fontWeight: 600 }}>✓ Auto-signed up</span>
                ) : (
                  <>
                    <div style={{ color: '#ef4444', fontWeight: 600, marginBottom: 4 }}>✕ Failed to sign up</div>
                    {attempt.lesson_title && (
                      <div className={modalStyles.errorModalRawError} style={{ marginTop: 8 }}>{attempt.lesson_title}</div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        ))}

        <div className={modalStyles.errorModalFooter}>
          <button className={modalStyles.errorModalDismissBtn} onClick={onClose}>Dismiss</button>
        </div>
      </div>
    </div>
  )
}

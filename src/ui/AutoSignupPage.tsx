import type { ArboxLesson } from '../api/arbox'
import layoutStyles from '../styles/layout.module.css'
import componentStyles from '../styles/components.module.css'
import autoSignupStyles from '../styles/auto_signup.module.css'
import type { AutoSignupEntry } from '../services/syncStorage'

export function AutoSignupPage(props: {
  lessons?: (ArboxLesson | AutoSignupEntry)[]
  onRemoveAutoSignup?: (lessonId: number) => void
}) {
  const entries = props.lessons?.map(l => 'lesson' in l ? l.lesson : l) ?? []
  const sorted = [...entries].sort((a, b) => {
    const da = new Date(`${a.date} ${a.time}`).getTime()
    const db = new Date(`${b.date} ${b.time}`).getTime()
    return da - db
  })

  if (!props.lessons || props.lessons.length === 0) {
    return (
      <div className={layoutStyles.page}>
        <div className={`${componentStyles.card} ${componentStyles.muted}`}>
          No lessons selected for auto signup. Go to the Schedule tab and tap the auto-signup icon on any lesson.
        </div>
      </div>
    )
  }

  return (
    <div className={layoutStyles.page}>
      <div className={autoSignupStyles.autoSignupHeader}>
        <h2 className={autoSignupStyles.autoSignupTitle}>Auto Signup</h2>
        <p className={autoSignupStyles.autoSignupSubtitle}>
          Lessons selected for automatic booking from your weekly schedule.
        </p>
      </div>

      <div className={autoSignupStyles.autoSignupList}>
        {sorted.map((l) => {
          const dateStr = new Date(l.date).toLocaleDateString(undefined, {
            weekday: 'short', month: 'short', day: 'numeric'
          })

          return (
            <div key={`${l.id}-${l.time}`} className={autoSignupStyles.autoSignupCard}>
              <div className={autoSignupStyles.autoSignupMain}>
                <div className={autoSignupStyles.autoSignupDateTime}>
                  <div className={autoSignupStyles.autoSignupDate}>{dateStr}</div>
                  <div className={autoSignupStyles.autoSignupTime}>{l.time?.slice(0, 5)}</div>
                </div>
                <div className={autoSignupStyles.autoSignupDetails}>
                  <div className={autoSignupStyles.autoSignupCategory}>{l.box_categories?.name || 'Class'}</div>
                  <div className={autoSignupStyles.autoSignupCoach}>with {l.coach?.full_name || 'Coach'}</div>
                  {l.locations_box?.location && (
                    <div className={autoSignupStyles.autoSignupLocation}>{l.locations_box.location}</div>
                  )}
                </div>
              </div>
              <button
                className={`${componentStyles.btn} ${autoSignupStyles.removeBtn}`}
                onClick={() => props.onRemoveAutoSignup?.(l.id)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
                Remove
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

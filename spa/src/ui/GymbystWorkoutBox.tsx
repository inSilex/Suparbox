import { useState } from 'react'
import type { GymbystWorkout } from '@shared/gymbyst'
import styles from '../styles/gymbyst.module.css'

/**
 * One published workout as a collapsible box, expanded by default: the
 * workout title and text (plus the group's description) are the point, so
 * collapsing is opt-in. The membership types it is associated with are a
 * filter concern (Connections tab), not per-box content, so they stay out.
 */
export function GymbystWorkoutBox({ workout }: { workout: GymbystWorkout }) {
  const [open, setOpen] = useState(true)
  return (
    <div className={styles.box}>
      <button
        type="button"
        className={styles.boxHeader}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span
          className={styles.colorDot}
          style={{ backgroundColor: workout.group_color || '#9ca3af' }}
        ></span>
        <span className={styles.groupName}>{workout.group_name}</span>
        <svg
          className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div className={styles.boxBody}>
          {workout.name && <div className={styles.workoutName}>{workout.name}</div>}
          {workout.description && <div className={styles.workoutDescription}>{workout.description}</div>}
          {workout.group_description && <div className={styles.groupDescription}>{workout.group_description}</div>}
        </div>
      )}
    </div>
  )
}

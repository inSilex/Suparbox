import { FriendAvatars } from './FriendAvatars'
import weeklyScheduleStyles from '../styles/weekly_schedule.module.css'
import componentStyles from '../styles/components.module.css'
import type { ArboxLesson } from '../api/arbox'

interface LessonInfoSectionProps {
  lesson: ArboxLesson
  onStandby: boolean
  standbyPos: number | null
  bookingsLabel: string
  waitlistLabel: string | null
  friendIds: Set<number>
  isRegistrationDisabled?: boolean
  /** Opens the registered-people dialog when provided (occupancy becomes clickable). */
  onShowAttendees?: () => void
}

export function LessonInfoSection(props: LessonInfoSectionProps) {
  const { lesson, onStandby, standbyPos, bookingsLabel, waitlistLabel, friendIds, isRegistrationDisabled, onShowAttendees } = props
  
  const regStyle = isRegistrationDisabled ? { color: '#5c5d60' } : undefined

  return (
    <>
      <div
        className={`${weeklyScheduleStyles.lessonBookings}${onShowAttendees ? ` ${weeklyScheduleStyles.lessonBookingsClickable}` : ''}`}
        style={regStyle}
        onClick={onShowAttendees}
      >
        {onStandby && standbyPos !== null ? (
          <>Waitlist position #{standbyPos}{friendIds.size > 0 && lesson.booked_users && lesson.booked_users.length > 0 ? (
            <span className={weeklyScheduleStyles.friendAvatarsInline}><FriendAvatars bookedUsers={lesson.booked_users} friendIds={friendIds} /></span>
          ) : null}</>
        ) : (
          <>
            {bookingsLabel}{friendIds.size > 0 && lesson.booked_users && lesson.booked_users.length > 0 ? (
              <span className={weeklyScheduleStyles.friendAvatarsInline}><FriendAvatars bookedUsers={lesson.booked_users} friendIds={friendIds} /></span>
            ) : null}
          </>
        )}
      </div>
      {waitlistLabel && (
        <div className={weeklyScheduleStyles.lessonWaitlist} style={regStyle}>{onStandby && standbyPos !== null ? `${waitlistLabel}, you're #${standbyPos}` : waitlistLabel}</div>
      )}
    </>
  )
}

interface LessonCardProps {
  lesson: ArboxLesson
  isPast: boolean
  booked: boolean
  onStandby: boolean
  standbyPos: number | null
  busy: 'subbing' | 'unsubbing' | 'joining' | 'leaving' | null
  boxLabel: string
  coachName: string
  bookingsLabel: string
  waitlistLabel: string | null
  hasFriends: boolean
  friendIds: Set<number>
  isRegistrationDisabled?: boolean
  isInAutoSignup?: boolean
  onToggleAutoSignup?: () => void
  onShowAttendees?: () => void
  
  // Actions (callbacks)
  onSubscribe: () => void
  onUnsubscribe: () => void
  onJoinStandby: () => void
  onLeaveStandby: () => void
  onOpenInvite: () => void
  
  // Styling hooks for different contexts
  rootClassName?: string
}

export function LessonCard(props: LessonCardProps) {
  const {
    lesson, isPast, booked, onStandby, standbyPos, busy,
    boxLabel, coachName, bookingsLabel, waitlistLabel, hasFriends, friendIds,
    isRegistrationDisabled, isInAutoSignup, onToggleAutoSignup, onShowAttendees,
    onSubscribe, onUnsubscribe, onJoinStandby, onLeaveStandby, onOpenInvite,
    rootClassName
  } = props

  const regStyle = isRegistrationDisabled ? { color: '#5c5d60' } : undefined
  const coachStyle = isRegistrationDisabled ? { color: '#5c5d60' } : undefined
  const clubStyle = isRegistrationDisabled ? { color: '#858689' } : undefined

  return (
    <div className={`${rootClassName} ${onStandby ? weeklyScheduleStyles.lessonRowStandby : ''}`}>
      <div className={weeklyScheduleStyles.lessonInfo}>
        <div className={weeklyScheduleStyles.lessonTime} style={regStyle}>{lesson.time ? lesson.time.slice(0, 5) : '—'}</div>
        <div className={weeklyScheduleStyles.lessonClub} style={clubStyle}>{boxLabel}</div>
        <div className={weeklyScheduleStyles.lessonInstructorName} style={coachStyle}>{coachName}</div>
        <LessonInfoSection
          lesson={lesson}
          onStandby={onStandby}
          standbyPos={standbyPos}
          bookingsLabel={bookingsLabel}
          waitlistLabel={waitlistLabel}
          friendIds={friendIds}
          isRegistrationDisabled={isRegistrationDisabled}
          onShowAttendees={onShowAttendees}
        />
      </div>
      
      {!isPast && (
        <div className={weeklyScheduleStyles.lessonActions}>
          <LessonActions
            lesson={lesson}
            booked={booked}
            onStandby={onStandby}
            standbyPos={standbyPos}
            onOpenInvite={onOpenInvite}
            onSubscribe={onSubscribe}
            onUnsubscribe={onUnsubscribe}
            onJoinStandby={onJoinStandby}
            onLeaveStandby={onLeaveStandby}
            busy={busy}
            hasFriends={hasFriends}
            friendIds={friendIds}
            isRegistrationDisabled={isRegistrationDisabled}
            isInAutoSignup={isInAutoSignup}
            onToggleAutoSignup={onToggleAutoSignup}
          />
        </div>
      )}
    </div>
  )
}

export function LessonActions(props: {
  lesson: ArboxLesson
  booked: boolean
  onStandby: boolean
  standbyPos: number | null
  onOpenInvite: () => void
  onSubscribe: () => void
  onUnsubscribe: () => void
  onJoinStandby: () => void
  onLeaveStandby: () => void
  busy: 'subbing' | 'unsubbing' | 'joining' | 'leaving' | null
  hasFriends: boolean
  friendIds: Set<number>
  isRegistrationDisabled?: boolean
  isInAutoSignup?: boolean
  onToggleAutoSignup?: () => void
}) {
  const { booked, onStandby, standbyPos, busy, hasFriends, isRegistrationDisabled, isInAutoSignup, onToggleAutoSignup } = props

  return (
    <div className={weeklyScheduleStyles.lessonActionsRow}>
      {booked ? (
        <>
          {hasFriends && (
            <button className={`${componentStyles.btn} ${weeklyScheduleStyles.btnMobile} ${componentStyles.btnInvite} ${isRegistrationDisabled ? weeklyScheduleStyles.disabledBtn : ''}`} disabled={!!busy} onClick={(e) => { e.stopPropagation(); props.onOpenInvite() }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
              <span >Invite</span >
            </button>
          )}
          <button className={`${componentStyles.btn} ${weeklyScheduleStyles.btnMobile} ${componentStyles.btnUnsubscribe} ${isRegistrationDisabled ? weeklyScheduleStyles.disabledBtn : ''}`} disabled={busy === 'unsubbing'} onClick={(e) => { e.stopPropagation(); props.onUnsubscribe() }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            <span >{busy === 'unsubbing' ? 'Leaving…' : (
              <>
                <span >Leave</span >
              </>
            )}</span >
          </button>
        </>
      ) : onStandby ? (
        <button className={`${componentStyles.btn} ${weeklyScheduleStyles.btnMobile} ${componentStyles.btnWaitlist} ${isRegistrationDisabled ? weeklyScheduleStyles.disabledBtn : ''}`} disabled={busy === 'leaving'} onClick={(e) => { e.stopPropagation(); props.onLeaveStandby() }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span >{busy === 'leaving' ? 'Leaving…' : (onStandby ? 'Pending' : `Waitlist${standbyPos !== null ? ` #${standbyPos}` : ''}`)}</span >
        </button>
      ) : props.lesson.free !== undefined && typeof props.lesson.free === 'number' && (props.lesson.free as number) > 0 ? (
        <button className={`${componentStyles.btn} ${weeklyScheduleStyles.btnMobile} ${componentStyles.btnJoin} ${isRegistrationDisabled ? weeklyScheduleStyles.disabledBtn : ''}`} disabled={busy === 'subbing' || isRegistrationDisabled} onClick={(e) => { e.stopPropagation(); props.onSubscribe() }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span >{busy === 'subbing' ? 'Joining…' : isRegistrationDisabled ? 'Locked' : 'Join'}</span >
        </button>
      ) : (
        <button className={`${componentStyles.btn} ${weeklyScheduleStyles.btnMobile} ${componentStyles.btnWaitlistJoin} ${isRegistrationDisabled ? weeklyScheduleStyles.disabledBtn : ''}`} disabled={busy === 'joining' || isRegistrationDisabled} onClick={(e) => { e.stopPropagation(); props.onJoinStandby() }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span >{busy === 'joining' ? 'Joining…' : isRegistrationDisabled ? 'Locked' : 'Waitlist'}</span >
        </button>
      )}
      {isRegistrationDisabled && onToggleAutoSignup && (
        <button className={`${componentStyles.btn} ${weeklyScheduleStyles.btnMobile} ${weeklyScheduleStyles.btnAutoSignup} ${isInAutoSignup ? weeklyScheduleStyles.btnAutoSignupActive : ''}`} onClick={(e) => { e.stopPropagation(); onToggleAutoSignup() }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill={isInAutoSignup ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" className={isInAutoSignup ? weeklyScheduleStyles.robotActive : ''}>
            <rect x="3" y="8" width="18" height="12" rx="2"/>
            <circle cx="9" cy="14" r="2.5" stroke="none" className={weeklyScheduleStyles.robotEye}/>
            <circle cx="15" cy="14" r="2.5" stroke="none" className={weeklyScheduleStyles.robotEye}/>
            <line x1="9" y1="8" x2="9" y2="4"/>
            <line x1="15" y1="8" x2="15" y2="4"/>
            <circle cx="9" cy="3" r="1"/>
            <circle cx="15" cy="3" r="1"/>
          </svg>
          <span >{isInAutoSignup ? 'Auto' : 'Auto'}</span >
        </button>
      )}
    </div >
  )
}

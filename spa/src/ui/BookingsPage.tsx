import { useState, useMemo } from 'react'
import type { ArboxLesson, ArboxFriendConnection } from '../api/arbox'
import { FriendAvatars } from './FriendAvatars'
import { FriendInviteModal } from './FriendInviteModal'
import { ConfirmDialog } from './ConfirmDialog'
import { LessonAttendeesDialog } from './LessonAttendeesDialog'
import { formatLessonDateTime } from './WeekUtils'
import layoutStyles from '../styles/layout.module.css'
import bookingsStyles from '../styles/bookings.module.css'
import componentStyles from '../styles/components.module.css'
import type { AutoSignupEntry } from '../services/syncStorage'

export function BookingsPage(props: {
  lessons: ArboxLesson[]
  onUnsubscribe?: (l: ArboxLesson) => void
  onSyncBooking?: (l: ArboxLesson) => void
  onUnsyncBooking?: (l: ArboxLesson) => void
  onError?: (msg: string, ctx?: string) => void
  onInviteFriend?: (lesson: ArboxLesson, friendUserId: number) => void
  friends?: ArboxFriendConnection[]
  currentUserId?: number
  syncedLessonIds?: Set<number>
  actionBusy?: Record<number, boolean>
  onRefresh?: () => void
  /** Per-lesson Sync/Unsync only work with a live connection; when false the buttons
   *  are muted but still clickable — the caller shows a "connect first" hint. */
  googleConnected?: boolean
  autoSignupLessons?: AutoSignupEntry[]
  onRemoveAutoSignup?: (lessonId: number) => void
}) {
  const {
    lessons, onUnsubscribe, onSyncBooking, onUnsyncBooking, onInviteFriend, friends, currentUserId, syncedLessonIds, actionBusy, onRefresh,
    googleConnected, autoSignupLessons, onRemoveAutoSignup
  } = props

  const [showHistory, setShowHistory] = useState(false)
  const [inviteOpenLessonId, setInviteOpenLessonId] = useState<number | null>(null)
  const [leaveTarget, setLeaveTarget] = useState<ArboxLesson | null>(null)
  const [attendeesLesson, setAttendeesLesson] = useState<ArboxLesson | null>(null)
  const inviteOpenLesson = lessons.find((l) => l.id === inviteOpenLessonId) || null

  const friendIds = useMemo(() => {
    if (!friends || !currentUserId) return new Set<number>()
    const ids = new Set<number>()
    for (const fc of friends) {
      if (fc.users_id === currentUserId && fc.friend_user?.is_user) ids.add(fc.friend_users_id)
      else if (fc.friend_users_id === currentUserId && fc.user?.is_user) ids.add(fc.users_id)
    }
    return ids
  }, [friends, currentUserId])


  const filtered = lessons.filter(l => showHistory ? true : (l.past === 0 || l.past === false))

  const sorted = [...filtered].sort((a, b) => {
    const da = new Date(`${a.date} ${a.time}`).getTime()
    const db = new Date(`${b.date} ${b.time}`).getTime()
    return db - da
  })

  const autoSignupEntries = useMemo(() => {
    if (!autoSignupLessons || autoSignupLessons.length === 0) return []
    const entries = autoSignupLessons.map(e => e.lesson).filter(l => l.past !== 1 && l.past !== true)
    return [...entries].sort((a, b) => {
      const da = new Date(`${a.date} ${a.time}`).getTime()
      const db = new Date(`${b.date} ${b.time}`).getTime()
      return da - db
    })
  }, [autoSignupLessons])

  function bookingsLabel(l: typeof lessons[0]) {
    const registered = typeof l.registered === 'number' ? l.registered : null
    const max = typeof l.max_users === 'number' ? l.max_users : null
    return registered === null ? '' : (max !== null ? `${registered} / ${max}` : String(registered))
  }

  return (
    <div className={`${layoutStyles.page} ${bookingsStyles.bookingsPage}`}>
      <div className={bookingsStyles.bookingsHeader}>
        <h2 className={bookingsStyles.bookingsTitle}>Sessions</h2>
        {onRefresh && (
          <button 
            className={`${componentStyles.btn} ${componentStyles.btnGhost} ${bookingsStyles.smallBtn}`} 
            onClick={onRefresh} 
          >
            Refresh
          </button>
        )}
      </div>

      {/* Sessions */}
      <div className={bookingsStyles.section}>
        <div className={bookingsStyles.sectionHeader}>
          <h3 className={bookingsStyles.sectionTitle}>Sessions</h3>
          <label className={`${componentStyles.label} ${bookingsStyles.customCheckbox}`}>
            <input
              type="checkbox"
              checked={showHistory}
              onChange={e => setShowHistory(e.target.checked)}
            />
            <span>Show History</span>
          </label>
        </div>
        {sorted.length === 0 ? (
          <div className={`${componentStyles.card} ${componentStyles.muted}`}>
            {showHistory ? "No history or upcoming sessions found." : "No upcoming sessions found. Try 'Show History'."}
          </div >
        ) : (
          <div className={bookingsStyles.bookingsList}>
            {sorted.map((l) => {
              const isPast = l.past === 1 || l.past === true
              const dateStr = new Date(l.date).toLocaleDateString(undefined, {
                weekday: 'short', month: 'short', day: 'numeric'
              })

              return (
                <div key={l.id} className={`${bookingsStyles.bookingCard} ${isPast ? bookingsStyles.bookingCardPast : ''}`}>
                  <div className={bookingsStyles.bookingMain}>
                    <div className={bookingsStyles.bookingDateTime}>
                      <div className={bookingsStyles.bookingDate}>{dateStr}</div >
                      <div className={bookingsStyles.bookingTime}>{l.time} - {l.end_time}</div >
                    </div >
                    <div className={bookingsStyles.bookingDetails}>
                      <div className={bookingsStyles.bookingCategory}>{l.box_categories?.name || 'Class'}</div >
                      <div className={bookingsStyles.bookingCoach}>with {l.coach?.full_name || 'Coach'}</div >
                      <div className={bookingsStyles.bookingLocation}>{l.locations_box?.location}</div >
                      <div
                        className={`${bookingsStyles.bookingOccupancy} ${bookingsStyles.bookingOccupancyClickable}`}
                        onClick={() => setAttendeesLesson(l)}
                      >
                        {bookingsLabel(l)}{friendIds.size > 0 && l.booked_users && l.booked_users.length > 0 ? (
                          <span className={bookingsStyles.friendAvatarsInline}><FriendAvatars bookedUsers={l.booked_users} friendIds={friendIds} /></span>
                        ) : null}
                      </div>
                    </div >
                  </div >

                  {!isPast && onUnsubscribe && (
                    <div className={bookingsStyles.bookingActions}>
                      {friends && friends.length > 0 && onInviteFriend && currentUserId && (
                        <>
                          <button
                            className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnInvite}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setInviteOpenLessonId(inviteOpenLessonId === l.id ? null : l.id)
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
                            Invite
                          </button>
                        </>
                      )}
                      <button
                        className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnUnsubscribe}`}
                        disabled={actionBusy?.[l.id]}
                        onClick={() => setLeaveTarget(l)}
                      >
                        {actionBusy?.[l.id] ? 'Leaving…' : (
                          <>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M18 6L6 18M6 6l12 12" />
                            </svg>
                            Leave
                          </>
                        )}
                      </button>
                      {onSyncBooking && (
                        syncedLessonIds?.has(l.id) ? (
                          <button
                            className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnGreenOutline} ${!googleConnected ? bookingsStyles.bookingActionBtnMuted : ''}`}
                            disabled={!!actionBusy?.[l.id]}
                            aria-disabled={!googleConnected}
                            title={!googleConnected ? 'Connect Google Calendar to manage this sync' : undefined}
                            onClick={() => onUnsyncBooking ? onUnsyncBooking(l) : onSyncBooking(l)}
                          >
                            {actionBusy?.[l.id] ? 'Removing…' : (
                              <>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                                  <line x1="16" y1="2" x2="16" y2="6"/>
                                  <line x1="8" y1="2" x2="8" y2="6"/>
                                  <line x1="3" y1="10" x2="21" y2="10"/>
                                </svg>
                                Unsync
                              </>
                            )}
                          </button>
                        ) : (
                          <button
                            className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnGreen} ${!googleConnected ? bookingsStyles.bookingActionBtnMuted : ''}`}
                            disabled={!!actionBusy?.[l.id]}
                            aria-disabled={!googleConnected}
                            title={!googleConnected ? 'Connect Google Calendar to sync this lesson' : undefined}
                            onClick={() => onSyncBooking(l)}
                          >
                            {actionBusy?.[l.id] ? 'Syncing…' : (
                              <>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                                  <line x1="16" y1="2" x2="16" y2="6"/>
                                  <line x1="8" y1="2" x2="8" y2="6"/>
                                  <line x1="3" y1="10" x2="21" y2="10"/>
                                </svg>
                                Sync
                              </>
                            )}
                          </button>
                        )
                      )}
                    </div >
                  )}
                  {isPast && (
                    <div className={bookingsStyles.bookingStatusBadge}>Completed</div >
                  )}
                </div >
              )
            })}
          </div >
        )}
      </div >

      {/* Auto Signup Section */}
      <div className={bookingsStyles.section}>
        <div className={bookingsStyles.sectionHeader}>
          <h3 className={bookingsStyles.sectionTitle}>Auto Signup</h3>
        </div>
        {!autoSignupEntries.length ? (
          <div className={`${componentStyles.card} ${componentStyles.muted}`}>
            No lessons selected for auto signup. Go to the Schedule tab and tap the auto-signup icon on any locked lesson.
          </div>
        ) : (
          <div className={bookingsStyles.autoSignupList}>
            {autoSignupEntries.map((l) => {
              const dateStr = new Date(l.date).toLocaleDateString(undefined, {
                weekday: 'short', month: 'short', day: 'numeric'
              })

              return (
                <div key={`${l.id}-${l.time}`} className={bookingsStyles.autoSignupCard}>
                  <div className={bookingsStyles.autoSignupMain}>
                    <div className={bookingsStyles.autoSignupDateTime}>
                      <div className={bookingsStyles.autoSignupDate}>{dateStr}</div>
                      <div className={bookingsStyles.autoSignupTime}>{l.time?.slice(0, 5)}</div>
                    </div>
                    <div className={bookingsStyles.autoSignupDetails}>
                      <div className={bookingsStyles.autoSignupCategory}>{l.box_categories?.name || 'Class'}</div>
                      <div className={bookingsStyles.autoSignupCoach}>with {l.coach?.full_name || 'Coach'}</div>
                      {l.locations_box?.location && (
                        <div className={bookingsStyles.autoSignupLocation}>{l.locations_box.location}</div>
                      )}
                    </div>
                  </div>
                  {onRemoveAutoSignup && (
                    <button
                      className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnUnsubscribe}`}
                      onClick={() => onRemoveAutoSignup(l.id)}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M18 6L6 18M6 6l12 12" />
                      </svg>
                      Remove
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div >

      {/* Friend invite modal */}
      {inviteOpenLesson && friends && currentUserId && onInviteFriend && (
        <FriendInviteModal
          friends={friends}
          currentUserId={currentUserId}
          lessonLabel={`${inviteOpenLesson.date} ${inviteOpenLesson.time?.slice(0, 5)} — ${inviteOpenLesson.box_categories?.name || 'Class'}`}
          bookedUserIds={new Set((inviteOpenLesson.booked_users ?? []).map((u: any) => u.id))}
          onSelect={(friendId) => {
            onInviteFriend(inviteOpenLesson, friendId)
            setInviteOpenLessonId(null)
          }}
          onClose={() => setInviteOpenLessonId(null)}
        />
      )}

      {leaveTarget && (
        <ConfirmDialog
          title="Leave lesson?"
          body={<>Leave <strong>{leaveTarget.box_categories?.name || 'Class'}</strong> on {formatLessonDateTime(leaveTarget.date, leaveTarget.time)}?</>}
          confirmLabel="Leave"
          onConfirm={() => {
            const l = leaveTarget
            setLeaveTarget(null)
            onUnsubscribe?.(l)
          }}
          onClose={() => setLeaveTarget(null)}
        />
      )}

      <LessonAttendeesDialog lesson={attendeesLesson} onClose={() => setAttendeesLesson(null)} />
    </div >
  )
}

import { useState, useMemo, useEffect } from 'react'
import type { ArboxLesson, ArboxFriendConnection } from '../api/arbox'
import { FriendAvatars } from './FriendAvatars'
import { FriendInviteModal } from './FriendInviteModal'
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
  googleConnected?: boolean
  googleConfigured?: boolean
  onConnectGoogle?: () => void
  onManualSync?: () => void
  onCancelSync?: () => void
  syncStatus?: 'idle' | 'syncing' | 'error' | 'connected'
  syncBusy?: boolean
  syncCompleteAt?: number | null
  syncOnLaunch?: boolean
  onToggleSyncOnLaunch?: () => void
  /** True right after a successful Google connection (OAuth return): the
   *  section expands so the Connected state and controls are visible. */
  syncJustConnected?: boolean
  onDismissSyncError?: () => void
  autoSignupLessons?: AutoSignupEntry[]
  onRemoveAutoSignup?: (lessonId: number) => void
}) {
  const {
    lessons, onUnsubscribe, onSyncBooking, onUnsyncBooking, onInviteFriend, friends, currentUserId, syncedLessonIds, actionBusy, onRefresh,
    googleConnected, googleConfigured = true, onConnectGoogle, onManualSync, onCancelSync, syncStatus, syncBusy,
    syncOnLaunch, onToggleSyncOnLaunch, syncCompleteAt, autoSignupLessons, onRemoveAutoSignup,
    onDismissSyncError, syncJustConnected
  } = props

  const showSyncComplete = syncCompleteAt && (Date.now() - syncCompleteAt < 5000)
  const [showHistory, setShowHistory] = useState(false)
  const [syncSectionCollapsed, setSyncSectionCollapsed] = useState(true)
  // A sync error must be visible: ignore the collapsed preference while the
  // section is in the error state, so the user always sees the explanation
  // and the Reconnect / Dismiss options.
  const sectionCollapsed = syncSectionCollapsed && syncStatus !== 'error'
  // A fresh successful connection (OAuth return) expands the section, so the
  // user immediately sees the Connected state and the sync controls instead
  // of landing on a collapsed section they have to discover.
  useEffect(() => {
    if (syncJustConnected) setSyncSectionCollapsed(false)
  }, [syncJustConnected])
  const [inviteOpenLessonId, setInviteOpenLessonId] = useState<number | null>(null)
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

  const syncStatusText = showSyncComplete ? 'Connected' : (syncBusy ? 'Syncing...' : (syncStatus === 'error' ? 'Error' : 'Connected'))
  const syncStatusColor = showSyncComplete ? '#22c55e' : (syncBusy ? '#f59e0b' : (syncStatus === 'error' ? '#ef4444' : '#22c55e'))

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

      {/* Google Calendar Sync Controls */}
      <div className={bookingsStyles.syncSection}>
        <div className={bookingsStyles.syncSectionHeader}>
          <svg className={bookingsStyles.syncIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
            <line x1="16" y1="2" x2="16" y2="6"/>
            <line x1="8" y1="2" x2="8" y2="6"/>
            <line x1="3" y1="10" x2="21" y2="10"/>
          </svg>
          <h3 className={bookingsStyles.syncSectionTitle}>Google Calendar Sync</h3>
          {sectionCollapsed && (
            <div className={bookingsStyles.syncHeaderRight}>
              <div className={bookingsStyles.syncStatus}>
                <span className={bookingsStyles.syncStatusDot} style={{ backgroundColor: syncStatusColor }}></span >
                {googleConnected ? syncStatusText : 'Disconnected'}
              </div>
              <button
                className={bookingsStyles.syncToggleBtn}
                onClick={() => setSyncSectionCollapsed(!syncSectionCollapsed)}
                title={sectionCollapsed ? 'Show details' : 'Collapse'}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {sectionCollapsed ? (
                    <>
                      <polyline points="6 9 12 15 18 9"/>
                    </>
                  ) : (
                    <>
                      <polyline points="18 15 12 9 6 15"/>
                    </>
                  )}
                </svg>
              </button>
            </div>
          )}
        </div>

        {!sectionCollapsed && (
          <>
            <p className={bookingsStyles.syncDescription}>Automatically sync your Arbox bookings to Google Calendar. Upcoming sessions will appear as calendar events, and cancelled classes will be removed.</p>
            {!googleConnected && syncStatus !== 'error' && googleConfigured && (
              <p className={bookingsStyles.syncNote}>You need to connect your Google account first before any syncing can happen.</p>
            )}
            {syncStatus === 'error' && (
              <div className={bookingsStyles.syncAlert} role="alert">
                <p className={bookingsStyles.syncAlertText}>
                  Google Calendar sync failed — your Google session may have expired or been
                  revoked. Reconnect to resume syncing, or dismiss to permanently clear the
                  stored credentials (the error will not come back until you reconnect).
                </p>
                <div className={bookingsStyles.syncAlertActions}>
                  {onConnectGoogle && (
                    <button
                      className={`${componentStyles.btn} ${bookingsStyles.btnConnect}`}
                      onClick={onConnectGoogle}
                    >
                      Reconnect
                    </button>
                  )}
                  {onDismissSyncError && (
                    <button
                      className={`${componentStyles.btn} ${componentStyles.btnGhost}`}
                      onClick={onDismissSyncError}
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        <div className={bookingsStyles.syncControls}>
          {sectionCollapsed ? (
            <>
            </>
          ) : (
            <>
              {!googleConnected ? (
                !googleConfigured ? (
                  // No credentials compiled in: a deployment problem, not
                  // something the user can act on — inform inline, no toast.
                  <p className={bookingsStyles.syncConfigNote}>
                    Google Calendar sync is not configured for this environment.
                    {' '}Set <code>VITE_GOOGLE_CLIENT_ID</code> / <code>VITE_GOOGLE_CLIENT_SECRET</code> to enable it.
                  </p>
                ) : (
                  // In the error state the alert above owns the actions
                  // (Reconnect / Dismiss) — no separate Connect button.
                  syncStatus !== 'error' && (
                    <button
                      className={`${componentStyles.btn} ${bookingsStyles.btnConnect}`}
                      onClick={onConnectGoogle}
                    >
                      Connect Google
                    </button>
                  )
                )
              ) : (
                <>
                  <div className={bookingsStyles.syncStatus}>
                    {showSyncComplete ? (
                      <>
                        <span className={bookingsStyles.syncStatusDot}></span>
                        Sync complete
                      </>
                    ) : syncBusy ? (
                      <>
                        <span className={`${bookingsStyles.syncStatusDot} ${bookingsStyles.syncStatusDotPulse}`}></span >
                        Syncing...
                      </>
                    ) : syncStatus === 'error' ? (
                      <>
                        <span className={bookingsStyles.syncStatusDot} style={{ backgroundColor: '#ef4444' }}></span >
                        Error — retry
                      </>
                    ) : (
                      <>
                        <span className={bookingsStyles.syncStatusDot}></span >
                        Connected
                      </>
                    )}
                  </div >
                  {!syncOnLaunch && onManualSync && (
                    <button
                      className={`${componentStyles.btn} ${bookingsStyles.btnGreen}`}
                      disabled={syncBusy}
                      onClick={onManualSync}
                    >
                      {syncBusy ? (
                        <>
                          <svg className={componentStyles.spinner} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M21 12a9 9 0 11-6.219-8.56"/>
                          </svg>
                          Syncing...
                        </>
                      ) : (
                        <>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M 1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>
                          </svg>
                          Sync now
                        </>
                      )}
                    </button>
                  )}
                  {onCancelSync && (
                    <button
                      className={`${componentStyles.btn} ${bookingsStyles.btnDisconnect}`}
                      onClick={onCancelSync}
                    >
                      Disconnect Google Calendar
                    </button>
                  )}
                </>
              )}
              {googleConnected && onToggleSyncOnLaunch && (
                <label className={`${componentStyles.label} ${bookingsStyles.customCheckbox}`}>
                  <input
                    type="checkbox"
                    checked={syncOnLaunch ?? false}
                    onChange={onToggleSyncOnLaunch}
                  />
                  <span>Sync on launch</span>
                </label>
              )}
            </>
          )}
        </div >
      </div >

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
                      <div className={bookingsStyles.bookingOccupancy}>
                        {bookingsLabel(l)}{friendIds.size > 0 && l.booked_users && l.booked_users.length > 0 ? (
                          <span className={bookingsStyles.friendAvatarsInline}><FriendAvatars bookedUsers={l.booked_users} friendIds={friendIds} /></span>
                        ) : null}
                      </div>
                    </div >
                  </div >

                  {!isPast && onUnsubscribe && (
                    <div className={bookingsStyles.bookingActions}>
                      {onSyncBooking && (
                        syncedLessonIds?.has(l.id) ? (
                          <button
                            className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnGreenOutline}`}
                            disabled={!googleConnected || actionBusy?.[l.id]}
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
                            className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${bookingsStyles.btnGreen}`}
                            disabled={!googleConnected || actionBusy?.[l.id]}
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
                        onClick={() => onUnsubscribe(l)}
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
    </div >
  )
}

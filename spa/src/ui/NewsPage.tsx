import type { ArboxBoxMessage, ArboxScheduleInvitation, ArboxLesson, ArboxFriendConnection, ArboxScheduleUser, ArboxFeedFriendRequest } from '../api/arbox'
import { friendRequestDisplayName } from '../api/feed'
import { FriendAvatars } from './FriendAvatars'
import componentStyles from '../styles/components.module.css'
import bookingsStyles from '../styles/bookings.module.css'

export function NewsPage(props: {
  messages: ArboxBoxMessage[]
  invitations: ArboxScheduleInvitation[]
  dismissedNewsIds: number[]
  freshNewsIds: number[]
  freshInviteIds: number[]
  onDismissNews: (id: number) => void
  onAcceptInvite: (inv: ArboxScheduleInvitation) => void
  onJoinStandbyInvite: (inv: ArboxScheduleInvitation) => void
  onDismissInvite: (inv: ArboxScheduleInvitation) => void
  inviteBusy: Set<number>
  friends?: ArboxFriendConnection[]
  currentUserId?: number
  friendRequests?: ArboxFeedFriendRequest[]
  friendRequestBusy?: Set<number>
  freshFriendRequestIds?: number[]
  onAcceptFriendRequest?: (req: ArboxFeedFriendRequest) => void
  onDismissFriendRequest?: (req: ArboxFeedFriendRequest) => void
}) {
  const {
    messages, invitations, dismissedNewsIds, freshNewsIds, freshInviteIds,
    onDismissNews, onAcceptInvite, onJoinStandbyInvite, onDismissInvite, inviteBusy,
    friends = [], currentUserId,
    friendRequests = [], friendRequestBusy, freshFriendRequestIds = [],
    onAcceptFriendRequest, onDismissFriendRequest,
  } = props

  // News stays visible until the user explicitly dismisses it. `freshNewsIds` /
  // `freshInviteIds` only mark items that arrived since the last launch —
  // they get one short blink during this session to draw the eye.
  const visibleNews = messages.filter(m => !dismissedNewsIds.includes(m.id))

  function getFriendIds(): Set<number> {
    if (!friends || !currentUserId) return new Set()
    const ids = new Set<number>()
    for (const fc of friends) {
      if (fc.users_id === currentUserId && fc.friend_user?.is_user) ids.add(fc.friend_users_id)
      else if (fc.friend_users_id === currentUserId && fc.user?.is_user) ids.add(fc.users_id)
    }
    return ids
  }

  function bookingsLabel(l: ArboxLesson | undefined) {
    if (!l) return null
    const registered = typeof l.registered === 'number' ? l.registered : null
    const max = typeof l.max_users === 'number' ? l.max_users : null
    return registered === null ? null : (max !== null ? `${registered} / ${max}` : String(registered))
  }

  function waitlistLabel(l: ArboxLesson | undefined) {
    if (!l) return null
    const standbyCount = Array.isArray(l.schedule_stand_by) ? l.schedule_stand_by.length : 0
    return standbyCount > 0 ? `+${standbyCount} waiting` : null
  }

  if (messages.length === 0 && invitations.length === 0 && friendRequests.length === 0) {
    return (
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '16px 24px' }}>
        <div style={{ textAlign: 'center', padding: 24, opacity: 0.5 }}>No news</div>
      </div>
    )
  }

  const friendIds = getFriendIds()

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {invitations.map(inv => {
        const fc = inv.friend_connection
        const inviter = fc?.friend_user || fc?.user
        const sched = inv.schedule as ArboxLesson | undefined
        const dateStr = sched?.date ? new Date(sched.date).toLocaleDateString(undefined, {
          weekday: 'short', month: 'short', day: 'numeric'
        }) : 'TBD'
        const timeStr = sched?.time?.slice(0, 5) ?? ''
        const isBusy = inviteBusy.has(inv.id)
        const regLabel = bookingsLabel(sched)
        const waitLabel = waitlistLabel(sched)

        const isFull = sched?.free === 0
        const onStandby = typeof sched?.user_in_standby === 'number' && sched.user_in_standby > 0
        return (
          <div key={`inv-${inv.id}`} className={`${bookingsStyles.bookingCard} ${bookingsStyles.announcementInvite}${freshInviteIds.includes(inv.id) ? ` ${bookingsStyles.feedItemFresh}` : ''}`}>
            <div className={bookingsStyles.bookingMain}>
              <div className={bookingsStyles.bookingDateTime}>
                <div className={bookingsStyles.bookingDate}>{dateStr}</div>
                <div className={bookingsStyles.bookingTime}>{timeStr}{timeStr && sched?.end_time ? ' - ' + sched.end_time.slice(0, 5) : ''}</div>
              </div>
              <div className={bookingsStyles.bookingDetails}>
                <div className={bookingsStyles.bookingCategory}>{sched?.box_categories?.name || 'Class'}</div>
                <div className={bookingsStyles.bookingCoach}>
                  {inviter?.full_name_shorten && <>Invited by {inviter.full_name_shorten}</>}
                  {sched?.coach?.full_name && <> with {sched.coach.full_name}</>}
                </div>
                {(regLabel || waitLabel) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <div style={{ fontSize: 12, color: 'var(--accent)' }}>
                      {regLabel}{waitLabel ? ` · ${waitLabel}` : ''}
                    </div>
                    <FriendAvatars bookedUsers={sched?.booked_users as ArboxScheduleUser[]} friendIds={friendIds} />
                  </div>
                )}
              </div>
            </div>
            <div className={bookingsStyles.bookingActions}>
              {!isFull ? (
                <button
                  className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${componentStyles.btnInvite}`}
                  onClick={() => onAcceptInvite(inv)}
                  disabled={isBusy}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="6 12 10 16 18 8"/></svg>
                  Accept
                </button>
              ) : (
                <button
                  className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn}`}
                  style={{ background: onStandby ? '#f59e0b' : '#3b82f6', color: '#fff' }}
                  onClick={() => onJoinStandbyInvite(inv)}
                  disabled={isBusy}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  {onStandby ? 'Pending' : 'Waitlist'}
                </button>
              )}
              <button
                className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${componentStyles.btnUnsubscribe}`}
                onClick={() => onDismissInvite(inv)}
                disabled={isBusy}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                Dismiss
              </button>
            </div>
          </div>
        )
      })}

      {friendRequests.map(req => {
        const user = req.friend_connection?.user
        const name = friendRequestDisplayName(req)
        const isBusy = friendRequestBusy?.has(req.id) ?? false
        const isNew = freshFriendRequestIds.includes(req.id)
        return (
          <div key={`friend-${req.id}`} className={`${bookingsStyles.bookingCard}${isNew ? ` ${bookingsStyles.feedItemFresh}` : ''}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              {user?.image ? (
                <img src={user.image} alt="" className={bookingsStyles.friendAvatarImg} />
              ) : (
                <div className={bookingsStyles.friendAvatarFallback}>
                  {((user?.first_name?.[0] ?? '') + (user?.last_name?.[0] ?? '')) || '?'}
                </div>
              )}
              <span style={{ flex: 1, color: 'var(--text-h)', fontSize: 14, minWidth: 0 }}>
                <b>{name}</b> sent you a friend request
              </span>
            </div>
            <div className={bookingsStyles.bookingActions}>
              <button
                className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${componentStyles.btnInvite}`}
                onClick={() => onAcceptFriendRequest?.(req)}
                disabled={isBusy}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="6 12 10 16 18 8"/></svg>
                Accept
              </button>
              <button
                className={`${componentStyles.btn} ${bookingsStyles.bookingActionBtn} ${componentStyles.btnUnsubscribe}`}
                onClick={() => onDismissFriendRequest?.(req)}
                disabled={isBusy}
                aria-label="Dismiss friend request"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                Dismiss
              </button>
            </div>
          </div>
        )
      })}

      {visibleNews.map(m => {
        const isNew = freshNewsIds.includes(m.id)
        return (
          <div key={`news-${m.id}`} className={`${bookingsStyles.bookingCard}${isNew ? ` ${bookingsStyles.feedItemFresh}` : ''}`}>
            <span style={{ flex: 1, color: 'var(--text-h)', fontSize: 14 }}>
              <b>{m.box?.name || 'Club News'}:</b> {m.subject || 'New update available'}
            </span>
            <div className={bookingsStyles.bookingActions}>
              <button
                className={bookingsStyles.newsDismissBtn}
                aria-label="Dismiss news"
                onClick={() => onDismissNews(m.id)}
              >
                ✕
              </button>
            </div>
          </div>
        )
      })}

      {messages.length > 0 && visibleNews.length === 0 && (
        <div style={{ textAlign: 'center', padding: 24, opacity: 0.5 }}>All caught up</div>
      )}
    </div>
  )
}

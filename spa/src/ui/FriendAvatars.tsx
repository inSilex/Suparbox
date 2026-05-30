import type { ArboxScheduleUser } from '../api/arbox'
import bookingsStyles from '../styles/bookings.module.css'

const MAX_AVATARS = 3

export function FriendAvatars(props: { bookedUsers?: ArboxScheduleUser[]; friendIds: Set<number> }) {
  const friends = (props.bookedUsers ?? []).filter(u => u.is_user && props.friendIds.has(u.id))
  if (friends.length === 0) return null
  
  const visible = friends.slice(0, MAX_AVATARS)
  const overflow = friends.length - MAX_AVATARS

  return (
    <div className={bookingsStyles.friendAvatars}>
      {visible.map((u) => (
        <div key={u.id} className={bookingsStyles.friendAvatarWrapper}>
          {u.image ? (
            <img src={u.image} alt="" className={bookingsStyles.friendAvatarImg} />
          ) : (
            <div className={bookingsStyles.friendAvatarFallback}>{(u.first_name?.[0] ?? '') + (u.last_name?.[0] ?? '')}</div>
          )}
          {u.full_name && <span className={bookingsStyles.friendTooltip}>{u.full_name}</span>}
        </div>
      ))}
      {overflow > 0 && (
        <div className={bookingsStyles.friendAvatarWrapper}>
          <div className={`${bookingsStyles.friendAvatarFallback} ${bookingsStyles.friendAvatarOverflow}`}>+{overflow}</div>
        </div>
      )}
    </div>
  )
}

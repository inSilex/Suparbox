import { useState, useCallback, useEffect } from 'react'
import type { ArboxClient, ArboxBoxMessage, ArboxScheduleInvitation } from '../api/arbox'
import { saveSeenMessages, getSeenMessages, getNotifiedFeedIds, saveNotifiedFeedIds } from '../ui/storage'

export function useFeed(client: ArboxClient | null) {
  const [feedMessages, setFeedMessages] = useState<ArboxBoxMessage[]>([])
  const [dismissedNewsIds, setDismissedNewsIds] = useState<number[]>(() => getSeenMessages())
  const [scheduleInvitations, setScheduleInvitationsState] = useState<ArboxScheduleInvitation[]>([])
  // Items considered "new" during this session — the ones that trigger the
  // auto-open of the News tab and the "new" blink animation. Kept in memory so
  // that marking them notified in localStorage doesn't kill the animation
  // immediately after it started.
  const [freshNewsIds, setFreshNewsIds] = useState<number[]>([])
  const [freshInviteIds, setFreshInviteIds] = useState<number[]>([])

  async function fetchFeed(): Promise<void> {
    if (!client) return
    try {
      const res = await client.feed()
      const messages = res.boxMessage ?? []
      setFeedMessages(messages)
      const topPriorityItems: any[] = (res as any)?.topPriority?.items ?? []
      const invitations: ArboxScheduleInvitation[] = topPriorityItems
        .filter((item: any) => item.action === 'scheduleInvitation')
        .map((item: any) => {
          const fcUser = item.friend_connection?.user ?? null
          return {
            id: item.id,
            users_id: item.users_id ?? 0,
            friend_connection_id: item.friend_connection_id ?? 0,
            schedule_id: item.schedule_id,
            action: item.action,
            created_at: item.created_at,
            schedule: item.schedule ? {
              id: item.schedule.id,
              date: item.schedule.date || '',
              time: item.schedule.time || '',
              end_time: item.schedule.end_time ?? null,
              date_time: item.schedule.date_time ?? null,
              day_of_week: item.schedule.day_of_week ?? null,
              coach_fk: item.schedule.coach_fk ?? null,
              second_coach_fk: item.schedule.second_coach_fk ?? null,
              box_fk: item.schedule.box_fk ?? 0,
              locations_box_fk: item.schedule.locations_box_fk ?? null,
              max_users: item.schedule.max_users ?? null,
              has_spots: item.schedule.has_spots ?? null,
              enable_registration_time: item.schedule.enable_registration_time ?? null,
              status: item.schedule.status ?? null,
              past: item.schedule.past ?? null,
              user_booked: item.schedule.user_booked ?? null,
              user_in_standby: item.schedule.user_in_standby ?? null,
              stand_by_position: item.schedule.stand_by_position ?? null,
              registered: item.schedule.registered ?? null,
              free: item.schedule.free ?? null,
              booked_users: item.schedule.booked_users ?? null,
              schedule_stand_by: item.schedule.schedule_stand_by ?? null,
              coach: item.schedule.coach ?? null,
              second_coach: item.schedule.second_coach ?? null,
              box_categories: item.schedule.box_categories ?? null,
              locations_box: item.schedule.locations_box ?? null,
              series: item.schedule.series ?? null,
            } : undefined,
            friend_connection: fcUser ? {
              user: fcUser,
              friend_user: fcUser,
            } : undefined,
          } as ArboxScheduleInvitation
        })
      setScheduleInvitationsState(invitations)

      // Freshness bookkeeping:
      // - news is "fresh" when it is neither dismissed nor already notified;
      // - invitations (friend requests) are "fresh" when not yet notified.
      // Fresh content triggers the one-time auto-open of the News tab (App
      // watches freshNewsIds/freshInviteIds). Once surfaced we record the ids
      // as notified so the same item doesn't auto-open the app again on the
      // next launch.
      // Dev-only retest trigger: ?freshMock=1 makes every item the backend
      // returns count as fresh (dismissed news excepted) and never records it
      // as notified — so the auto-open + blink replay on every reload while
      // the parameter is present. Inert in production builds.
      const freshMock = import.meta.env.DEV &&
        new URLSearchParams(window.location.search).has('freshMock')

      const dismissed = getSeenMessages()
      const notified = getNotifiedFeedIds()
      const freshNews = messages.filter(m =>
        !dismissed.includes(m.id) && (freshMock || !notified.news.includes(m.id)))
      const freshInvites = invitations.filter(i =>
        freshMock || !notified.invites.includes(i.id))

      setFreshNewsIds(prev => Array.from(new Set([...prev, ...freshNews.map(m => m.id)])))
      setFreshInviteIds(prev => Array.from(new Set([...prev, ...freshInvites.map(i => i.id)])))

      // Cleanup: forget stored ids the backend no longer returns, so storage
      // doesn't grow stale — and an item that comes back is fresh again.
      const msgIds = new Set(messages.map(m => m.id))
      const invIds = new Set(invitations.map(i => i.id))
      saveSeenMessages(dismissed.filter(id => msgIds.has(id)))
      if (freshMock) {
        // Replay mode: keep only the pruning behavior, record nothing new.
        saveNotifiedFeedIds({
          news: notified.news.filter(id => msgIds.has(id)),
          invites: notified.invites.filter(id => invIds.has(id)),
        })
      } else {
        saveNotifiedFeedIds({
          news: Array.from(new Set([...notified.news, ...freshNews.map(m => m.id)])).filter(id => msgIds.has(id)),
          invites: Array.from(new Set([...notified.invites, ...freshInvites.map(i => i.id)])).filter(id => invIds.has(id)),
        })
      }
    } catch (e) {
      console.error('Failed to fetch feed', e)
    }
  }

  useEffect(() => {
    if (client) {
      fetchFeed()
    }
  }, [client])

  const dismissNews = useCallback(async (id: number) => {
    const next = Array.from(new Set([...dismissedNewsIds, id]))
    setDismissedNewsIds(next)
    saveSeenMessages(next)
  }, [dismissedNewsIds])

  return {
    feedMessages,
    dismissedNewsIds,
    freshNewsIds,
    freshInviteIds,
    onDismissNews: dismissNews,
    fetchFeed,
    scheduleInvitations,
    setScheduleInvitationsState
  }
}

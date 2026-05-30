import { useState, useCallback, useEffect } from 'react'
import type { ArboxClient, ArboxBoxMessage, ArboxScheduleInvitation } from '../api/arbox'
import { saveSeenMessages, getSeenMessages } from '../ui/storage'

export function useFeed(client: ArboxClient | null) {
  const [feedMessages, setFeedMessages] = useState<ArboxBoxMessage[]>([])
  const [seenIds, setSeenIds] = useState<number[]>(() => getSeenMessages())
  const [scheduleInvitations, setScheduleInvitationsState] = useState<ArboxScheduleInvitation[]>([])

  async function fetchFeed(): Promise<void> {
    if (!client) return
    try {
      const res = await client.feed()
      setFeedMessages(res.boxMessage ?? [])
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
    const newSeenIds = Array.from(new Set([...seenIds, id]))
    setSeenIds(newSeenIds)
    saveSeenMessages(newSeenIds)
  }, [seenIds])

  return {
    feedMessages,
    seenIds,
    unreadCount: feedMessages.filter(m => !seenIds.includes(m.id)).length,
    onDismissNews: dismissNews,
    fetchFeed,
    scheduleInvitations,
    setScheduleInvitationsState
  }
}

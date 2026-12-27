import { useState, useCallback, useEffect } from 'react'
import type {
  ArboxClient,
  ArboxBoxMessage,
  ArboxScheduleInvitation,
  ArboxFeedFriendRequest,
  ArboxMembershipUsage,
} from '../api/arbox'
import {
  extractFeedFriendRequests,
  extractFeedBoxMessages,
  friendRequestRequesterId,
} from '../api/feed'
import { parseArboxApiError } from '../api/errors'
import { saveSeenMessages, getSeenMessages, getNotifiedFeedIds, saveNotifiedFeedIds } from '../ui/storage'

export type UseFeedOptions = {
  onError?: (msg: string) => void
  currentUserId?: number
}

export function useFeed(client: ArboxClient | null, options: UseFeedOptions = {}) {
  const { onError, currentUserId } = options
  const [feedMessages, setFeedMessages] = useState<ArboxBoxMessage[]>([])
  const [dismissedNewsIds, setDismissedNewsIds] = useState<number[]>(() => getSeenMessages())
  const [scheduleInvitations, setScheduleInvitationsState] = useState<ArboxScheduleInvitation[]>([])
  const [friendRequests, setFriendRequests] = useState<ArboxFeedFriendRequest[]>([])
  // Monthly lesson quota per membership (feed `memberships` section) —
  // surfaced in the profile bubble; the memberships endpoint lacks it.
  const [feedMemberships, setFeedMemberships] = useState<ArboxMembershipUsage[]>([])
  const [friendRequestBusy, setFriendRequestBusy] = useState<Set<number>>(new Set())
  // Items considered "new" during this session — the ones that trigger the
  // auto-open of the News tab and the "new" blink animation. Kept in memory so
  // that marking them notified in localStorage doesn't kill the animation
  // immediately after it started.
  const [freshNewsIds, setFreshNewsIds] = useState<number[]>([])
  const [freshInviteIds, setFreshInviteIds] = useState<number[]>([])
  const [freshFriendRequestIds, setFreshFriendRequestIds] = useState<number[]>([])

  const markFriendRequestBusy = useCallback((id: number) => {
    setFriendRequestBusy(prev => new Set(prev).add(id))
  }, [])

  const markFriendRequestNotBusy = useCallback((id: number) => {
    setFriendRequestBusy(prev => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  async function fetchFeed(): Promise<void> {
    if (!client) return
    try {
      const res = await client.feed()
      const messages = extractFeedBoxMessages(res)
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
      const friendReqs = extractFeedFriendRequests(res)
      setFriendRequests(friendReqs)
      setFeedMemberships((res as any)?.memberships?.items ?? [])

      // Freshness bookkeeping:
      // - news is "fresh" when it is neither dismissed nor already notified;
      // - lesson invitations and friend requests are "fresh" when not yet
      //   notified. They share one id space (feed item ids), so their ids are
      //   recorded together in the same notified.invites list.
      // Fresh content triggers the one-time auto-open of the News tab (App
      // watches the fresh* id lists). Once surfaced we record the ids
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
      const freshFriendReqs = friendReqs.filter(r =>
        freshMock || !notified.invites.includes(r.id))

      setFreshNewsIds(prev => Array.from(new Set([...prev, ...freshNews.map(m => m.id)])))
      setFreshInviteIds(prev => Array.from(new Set([...prev, ...freshInvites.map(i => i.id)])))
      setFreshFriendRequestIds(prev => Array.from(new Set([...prev, ...freshFriendReqs.map(r => r.id)])))

      // Cleanup: forget stored ids the backend no longer returns, so storage
      // doesn't grow stale — and an item that comes back is fresh again.
      const msgIds = new Set(messages.map(m => m.id))
      const actionableIds = new Set<number>([
        ...invitations.map(i => i.id),
        ...friendReqs.map(r => r.id),
      ])
      saveSeenMessages(dismissed.filter(id => msgIds.has(id)))
      if (freshMock) {
        // Replay mode: keep only the pruning behavior, record nothing new.
        saveNotifiedFeedIds({
          news: notified.news.filter(id => msgIds.has(id)),
          invites: notified.invites.filter(id => actionableIds.has(id)),
        })
      } else {
        saveNotifiedFeedIds({
          news: Array.from(new Set([...notified.news, ...freshNews.map(m => m.id)])).filter(id => msgIds.has(id)),
          invites: Array.from(new Set([
            ...notified.invites,
            ...freshInvites.map(i => i.id),
            ...freshFriendReqs.map(r => r.id),
          ])).filter(id => actionableIds.has(id)),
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

  // Approve a friend request: POST /friendConnection {action: 'approveFriend',
  // profile: false}, then delete the feed card — exactly the sequence the
  // reference app performs (HAR 2026-11-29: approve, 0.7s later DELETE
  // /user/feed). The card delete is best-effort: an approved relation
  // (status !== 0) is filtered out of the list on the next fetch anyway.
  const onAcceptFriendRequest = useCallback(async (req: ArboxFeedFriendRequest): Promise<boolean> => {
    if (!client) return false
    const requesterId = friendRequestRequesterId(req, currentUserId)
    if (requesterId == null) return false
    markFriendRequestBusy(req.id)
    try {
      await client.friendConnectionAction({ id: requesterId, action: 'approveFriend', profile: false })
      try {
        await client.dismissFeedItem({ id: req.id })
      } catch {
        // approval already succeeded; card removal will self-heal
      }
      setFriendRequests(prev => prev.filter(r => r.id !== req.id))
      return true
    } catch (e) {
      onError?.(parseArboxApiError(e, 'Failed to accept the friend request.'))
      return false
    } finally {
      markFriendRequestNotBusy(req.id)
    }
  }, [client, currentUserId, onError, markFriendRequestBusy, markFriendRequestNotBusy])

  // Dismiss a friend request card. This is the official app's "decline":
  // there is no dedicated decline action — deleting the card is the whole
  // flow, and the pending relation survives server-side (it can still be
  // approved later from the requester's profile page).
  const onDismissFriendRequest = useCallback(async (req: ArboxFeedFriendRequest): Promise<boolean> => {
    if (!client) return false
    markFriendRequestBusy(req.id)
    try {
      await client.dismissFeedItem({ id: req.id })
      setFriendRequests(prev => prev.filter(r => r.id !== req.id))
      return true
    } catch (e) {
      onError?.(parseArboxApiError(e, 'Failed to dismiss the friend request.'))
      return false
    } finally {
      markFriendRequestNotBusy(req.id)
    }
  }, [client, onError, markFriendRequestBusy, markFriendRequestNotBusy])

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
    freshFriendRequestIds,
    onDismissNews: dismissNews,
    fetchFeed,
    scheduleInvitations,
    setScheduleInvitationsState,
    feedMemberships,
    friendRequests,
    friendRequestBusy,
    onAcceptFriendRequest,
    onDismissFriendRequest,
  }
}
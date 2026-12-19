import { useState, useCallback } from 'react'
import type { ArboxClient, ArboxScheduleInvitation } from '../api/arbox'
import { parseArboxApiError } from '../api/errors'

export function useInvitations(client: ArboxClient | null, membershipUserId: number | null, onError?: (msg: string) => void) {
  const [scheduleInvitations, setScheduleInvitations] = useState<ArboxScheduleInvitation[]>([])
  const [inviteBusy, setInviteBusy] = useState<Set<number>>(new Set())

  const setInvitations = useCallback((invitations: ArboxScheduleInvitation[]) => {
    setScheduleInvitations(invitations)
  }, [])

  const markInviteBusy = useCallback((id: number) => {
    setInviteBusy(prev => new Set(prev).add(id))
  }, [])

  const markInviteNotBusy = useCallback((id: number) => {
    setInviteBusy(prev => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  function parseError(e: unknown): string {
    return parseArboxApiError(e, 'Failed to accept invitation.')
  }

  const onAcceptInvite = useCallback(async (inv: ArboxScheduleInvitation) => {
    if (!client || !membershipUserId || !inv.schedule_id) return
    markInviteBusy(inv.id)
    try {
      await client.subscribeToLesson({
        schedule_id: inv.schedule_id,
        membership_user_id: membershipUserId,
      })
      setScheduleInvitations(prev => prev.filter(i => i.id !== inv.id))
    } catch (e) {
      onError?.(parseError(e))
    } finally {
      markInviteNotBusy(inv.id)
    }
  }, [client, membershipUserId, markInviteBusy, markInviteNotBusy, onError])

  const onJoinStandbyInvite = useCallback(async (inv: ArboxScheduleInvitation) => {
    if (!client || !membershipUserId || !inv.schedule_id) return
    markInviteBusy(inv.id)
    try {
      await client.joinStandby({
        schedule_id: inv.schedule_id,
        membership_user_id: membershipUserId,
      })
      setScheduleInvitations(prev => prev.filter(i => i.id !== inv.id))
    } catch (e) {
      onError?.(parseError(e))
    } finally {
      markInviteNotBusy(inv.id)
    }
  }, [client, membershipUserId, markInviteBusy, markInviteNotBusy, onError])

  const onDismissInvite = useCallback(async (inv: ArboxScheduleInvitation) => {
    if (!client) return
    markInviteBusy(inv.id)
    try {
      // The reference app appends the card's action when dismissing
      // lesson invitations (HAR 2026-12-13); match it.
      await client.dismissFeedItem({ id: inv.id, action: 'scheduleInvitation' })
      setScheduleInvitations(prev => prev.filter(i => i.id !== inv.id))
    } catch (e) {
      onError?.(parseError(e))
    } finally {
      markInviteNotBusy(inv.id)
    }
  }, [client, markInviteBusy, markInviteNotBusy, onError])

  return {
    scheduleInvitations,
    setScheduleInvitations,
    inviteBusy,
    markInviteBusy,
    markInviteNotBusy,
    setInvitations,
    onAcceptInvite,
    onJoinStandbyInvite,
    onDismissInvite
  }
}

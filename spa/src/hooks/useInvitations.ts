import { useState, useCallback } from 'react'
import type { ArboxClient, ArboxScheduleInvitation } from '../api/arbox'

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
    const err = e as Partial<{ message: string; status: number; bodyText: string }> & { message?: string }
    if (err?.status === 401 || err?.status === 403) return 'Authentication expired. Please log in again.'
    if (err?.status === 429) return 'Too many requests. Please wait a moment and try again.'
    if (err?.bodyText && err.status !== undefined) {
      try {
        const body = JSON.parse(err.bodyText)
        const msg = body?.error?.messageToUser || body?.message || body?.error?.message
        return Array.isArray(msg) ? (msg[0]?.message || msg[0]) : (msg || err.message || 'Failed to accept invitation.')
      } catch { /* ignore */ }
    }
    return err?.message || 'Failed to accept invitation.'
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
      await client.dismissFeedItem({ id: inv.id })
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

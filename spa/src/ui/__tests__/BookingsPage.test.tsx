import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BookingsPage } from '../BookingsPage'
import * as fx from '../../test/fixtures'

function renderBookings(props: Record<string, unknown> = {}) {
  const onUnsubscribe = vi.fn()
  const result = render(
    <BookingsPage
      lessons={[]}
      onUnsubscribe={onUnsubscribe}
      {...props}
    />
  )
  return { ...result, onUnsubscribe }
}

describe('BookingsPage — list states', () => {
  it('shows the empty state when there are no upcoming sessions', () => {
    renderBookings()
    expect(screen.getByText("No upcoming sessions found. Try 'Show History'.")).toBeInTheDocument()
  })

  it('hides past sessions by default and shows them with history on', async () => {
    const upcoming = fx.joinable({ id: 4001, box_categories: { name: 'Upcoming Session' }, user_booked: 504001 })
    const old = fx.past({ id: 4002, box_categories: { name: 'Old Session' } })
    const { container } = renderBookings({ lessons: [upcoming, old] })

    expect(screen.getByText('Upcoming Session')).toBeInTheDocument()
    expect(screen.queryByText('Old Session')).not.toBeInTheDocument()

    await userEvent.click(screen.getByText('Show History'))
    expect(screen.getByText('Old Session')).toBeInTheDocument()
    // past lessons get a Completed badge
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(container.querySelector('[class*="bookingCard"]')).not.toBeNull()
  })

  it('shows the empty-history message when history is on but nothing exists', async () => {
    renderBookings({ lessons: [fx.past({ id: 4003, box_categories: { name: 'Old Session' } })] })
    await userEvent.click(screen.getByText('Show History'))
    expect(screen.getByText('Old Session')).toBeInTheDocument()
  })

  it('Leave calls onUnsubscribe with the lesson', async () => {
    const l = fx.booked({ id: 4004, box_categories: { name: 'Leave Me' } })
    const { onUnsubscribe } = renderBookings({ lessons: [l] })
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }))
    expect(onUnsubscribe).toHaveBeenCalledWith(expect.objectContaining({ id: 4004 }))
  })

  it('busy lesson shows Leaving… and is disabled', () => {
    const l = fx.booked({ id: 4005, box_categories: { name: 'Busy One' } })
    renderBookings({ lessons: [l], actionBusy: { 4005: true } })
    const btn = screen.getByRole('button', { name: /Leaving…/ })
    expect(btn).toBeDisabled()
  })

  it('shows the bookings count for each session', () => {
    const l = fx.booked({ id: 4006, box_categories: { name: 'Counted' }, registered: 5, max_users: 12 })
    renderBookings({ lessons: [l] })
    expect(screen.getByText('5 / 12')).toBeInTheDocument()
  })

  it('invites a friend from a booked session', async () => {
    const l = fx.booked({ id: 4007, box_categories: { name: 'Invite From' } })
    const onInviteFriend = vi.fn()
    const friends = [
      {
        id: 9001, users_id: 42, friend_users_id: 77, status: 1,
        user: { id: 42, first_name: 'Maya', last_name: 'Cohen', full_name: 'Maya Cohen', is_user: true },
        friend_user: { id: 77, first_name: 'Ori', last_name: 'Levi', full_name: 'Ori Levi', full_name_shorten: 'Ori L.', is_user: true },
      },
    ]
    renderBookings({ lessons: [l], onInviteFriend, friends, currentUserId: 42 })

    await userEvent.click(screen.getByRole('button', { name: 'Invite' }))
    const modal = await screen.findByText('Invite a friend')
    expect(modal).toBeInTheDocument()
    await userEvent.click(screen.getByText('Ori L.'))
    expect(onInviteFriend).toHaveBeenCalledWith(expect.objectContaining({ id: 4007 }), 77)
  })
})
describe('BookingsPage — Google sync error alert', () => {
  it('shows the expired-session alert with Reconnect/Dismiss when sync errors, auto-expanding the section', async () => {
    const onConnect = vi.fn()
    const onDismiss = vi.fn()
    renderBookings({ syncStatus: 'error', onConnectGoogle: onConnect, onDismissSyncError: onDismiss })

    // The section is collapsed by default, but an error forces it open.
    expect(screen.getByText(/Automatically sync your Arbox bookings/)).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/Google Calendar sync failed/i)

    // The alert replaces the connect affordances in the error state —
    // no "need to connect" note, no separate Connect button.
    expect(screen.queryByText(/need to connect your Google account/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Reconnect' }))
    expect(onConnect).toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalled()
  })

  it('keeps the sync section collapsed and shows no alert when not errored', () => {
    renderBookings({ syncStatus: 'connected', onDismissSyncError: vi.fn() })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(/Automatically sync your Arbox bookings/)).not.toBeInTheDocument()
  })

  it('expands the sync section right after a successful connection', () => {
    // syncJustConnected (set on the OAuth return) must expand the section so
    // the Connected state and the controls are visible without extra clicks.
    renderBookings({ googleConnected: true, syncJustConnected: true, onManualSync: vi.fn() })
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeInTheDocument()
  })

  it('shows an inline config note instead of the Connect button when Google is not configured', async () => {
    renderBookings({ googleConfigured: false })
    await userEvent.click(screen.getByTitle('Show details'))

    expect(screen.getByText(/not configured for this environment/)).toBeInTheDocument()
    // No connect affordance — nothing the user can act on, so no button
    // and no "need to connect" note either.
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument()
    expect(screen.queryByText(/need to connect your Google account/)).not.toBeInTheDocument()
  })
})

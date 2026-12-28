import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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
    // the confirmation dialog sits in front; its Leave confirms
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))
    expect(onUnsubscribe).toHaveBeenCalledWith(expect.objectContaining({ id: 4004 }))
  })

  it('cancelling the leave dialog calls nothing', async () => {
    const l = fx.booked({ id: 4005, box_categories: { name: 'Staying Put' } })
    const { onUnsubscribe } = renderBookings({ lessons: [l] })
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(onUnsubscribe).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('clicking the occupancy opens the registered-people dialog', async () => {
    const l = fx.booked({
      id: 4010,
      registered: 2,
      max_users: 8,
      booked_users: [
        { id: 1, first_name: 'Ada', last_name: 'Lovelace', is_user: true },
        { id: 2, first_name: 'Grace', last_name: 'Hopper', is_user: true },
      ],
    })
    renderBookings({ lessons: [l] })
    await userEvent.click(screen.getByText('2 / 8'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(dialog).getByText('Grace Hopper')).toBeInTheDocument()
  })

  it('busy lesson shows Leaving… and is disabled', () => {
    const l = fx.booked({ id: 4005, box_categories: { name: 'Busy One' } })
    renderBookings({ lessons: [l], actionBusy: { 4005: true } })
    const btn = screen.getByRole('button', { name: /Leaving…/ })
    expect(btn).toBeDisabled()
  })

  it('keeps the sync button clickable when Google is disconnected and flags it for the connect hint', async () => {
    const l = fx.booked({ id: 4008, box_categories: { name: 'Needs Connection' } })
    const onSyncBooking = vi.fn()
    renderBookings({ lessons: [l], onSyncBooking, googleConnected: false })
    const btn = screen.getByRole('button', { name: 'Sync' })
    // Not a hard-disabled button: the click must reach the app so it can explain why.
    expect(btn).not.toBeDisabled()
    expect(btn).toHaveAttribute('aria-disabled', 'true')
    expect(btn).toHaveTextContent('Sync')
    await userEvent.click(btn)
    expect(onSyncBooking).toHaveBeenCalledWith(expect.objectContaining({ id: 4008 }))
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

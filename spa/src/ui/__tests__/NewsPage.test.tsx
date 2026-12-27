import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewsPage } from '../NewsPage'
import * as fx from '../../test/fixtures'
import type { ArboxBoxMessage, ArboxScheduleInvitation } from '../../api/types'
import type { ArboxFeedFriendRequest } from '../../api/arbox'

// Trimmed from the 2026-11-29 HAR: a pending friendRequest feed card.
function friendRequest(over: Record<string, unknown> = {}): ArboxFeedFriendRequest {
  return {
    id: 31107208,
    users_id: 42,
    friend_connection_id: 330869,
    schedule_id: null,
    action: 'friendRequest',
    cardAction: 'friendRequest',
    swipeable: true,
    created_at: '2026-11-22T15:20:01.000000Z',
    friend_connection: {
      id: 330869,
      users_id: 77,
      friend_users_id: 42,
      status: 0,
      user: {
        id: 77, first_name: 'Ori', last_name: 'Levi', full_name: 'Ori Levi',
        full_name_shorten: 'Ori L.', image: null, is_user: true,
      },
    },
    ...over,
  } as ArboxFeedFriendRequest
}

function newsItem(id: number, subject = `News ${id}`): ArboxBoxMessage {
  return {
    id, box: { id: 1, name: 'Main Club' }, subject,
    sender: null, type: 1, send_date: '2026-11-29 10:00', read: 0, seen: 0,
    attachment: null, attachment_type: null, user: null,
  } as unknown as ArboxBoxMessage
}

function invitation(id: number, sched: fxArboxLessonish, over: Record<string, unknown> = {}): ArboxScheduleInvitation {
  return {
    id, schedule_id: sched.id, status: 0, user_id: 42, created_at: '2026-11-29T10:00:00Z', updated_at: null,
    schedule: sched,
    friend_connection: {
      id: 1, users_id: 42, friend_users_id: 77, status: 1,
      user: { id: 42, first_name: 'Maya', last_name: 'Cohen', full_name: 'Maya Cohen', is_user: true },
      friend_user: { id: 77, first_name: 'Ori', last_name: 'Levi', full_name: 'Ori Levi', full_name_shorten: 'Ori L.', is_user: true },
    },
    ...over,
  } as unknown as ArboxScheduleInvitation
}

type fxArboxLessonish = ReturnType<typeof fx.joinable>

function renderNews(props: Record<string, unknown> = {}) {
  const onDismissNews = vi.fn()
  const onAcceptInvite = vi.fn()
  const onDismissInvite = vi.fn()
  const onJoinStandbyInvite = vi.fn()
  const result = render(
    <NewsPage
      messages={[]}
      invitations={[]}
      dismissedNewsIds={[]}
      freshNewsIds={[]}
      freshInviteIds={[]}
      onDismissNews={onDismissNews}
      onAcceptInvite={onAcceptInvite}
      onDismissInvite={onDismissInvite}
      onJoinStandbyInvite={onJoinStandbyInvite}
      inviteBusy={new Set<number>()}
      {...props}
    />
  )
  return { ...result, onDismissNews, onAcceptInvite, onDismissInvite, onJoinStandbyInvite }
}

describe('NewsPage — visibility states', () => {
  it('shows a "No news" message when there are no messages and no invitations', () => {
    renderNews()
    expect(screen.getByText('No news')).toBeInTheDocument()
  })

  it('shows news items with subject and club', () => {
    renderNews({ messages: [newsItem(1, 'Pool closed Friday')] })
    expect(screen.getByText(/Pool closed Friday/)).toBeInTheDocument()
    expect(screen.getByText(/Main Club/)).toBeInTheDocument()
  })

  it('hides dismissed news items', () => {
    renderNews({ messages: [newsItem(1, 'Old news'), newsItem(2, 'Fresh news')], dismissedNewsIds: [1] })
    expect(screen.queryByText(/Old news/)).not.toBeInTheDocument()
    expect(screen.getByText(/Fresh news/)).toBeInTheDocument()
  })

  it('shows "All caught up" when all messages are dismissed', () => {
    renderNews({ messages: [newsItem(1, 'Read it')], dismissedNewsIds: [1] })
    expect(screen.getByText('All caught up')).toBeInTheDocument()
  })

  it('marks fresh news with the fresh class only (no pill)', () => {
    renderNews({ messages: [newsItem(3, 'Fresh drop'), newsItem(4, 'Older item')], freshNewsIds: [3] })
    expect(screen.queryByText('New')).not.toBeInTheDocument()
    const fresh = screen.getByText('Fresh drop').closest('div')
    expect(fresh?.className).toMatch(/feedItemFresh/)
    const older = screen.getByText('Older item').closest('div')
    expect(older?.className).not.toMatch(/feedItemFresh/)
  })

  it('marks fresh lesson invitations with the fresh class', () => {
    renderNews({ invitations: [invitation(21, fx.joinable({ id: 9001 }))], freshInviteIds: [21] })
    const card = screen.getByText(/Invited by/).closest("[class*='bookingCard']")
    expect(card?.className).toMatch(/feedItemFresh/)
  })

  it('dismiss fires onDismissNews with the item id', async () => {
    const { onDismissNews } = renderNews({ messages: [newsItem(5)] })
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss news' }))
    expect(onDismissNews).toHaveBeenCalledWith(5)
  })

  it('renders invitations with inviter name', () => {
    const sched = fx.joinable({ id: 8001, box_categories: { name: 'Boxing' }, registered: 2, free: 8 })
    renderNews({ invitations: [invitation(11, sched)] })
    expect(screen.getByText('Boxing')).toBeInTheDocument()
    expect(screen.getByText(/Invited by Ori L\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
  })

  it('full invited lesson offers Waitlist instead of Accept', () => {
    const sched = fx.full({ id: 8002, box_categories: { name: 'Full Invite' } })
    renderNews({ invitations: [invitation(12, sched)] })
    expect(screen.getByRole('button', { name: 'Waitlist' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  })

  it('accept fires onAcceptInvite; dismiss fires onDismissInvite', async () => {
    const inv = invitation(13, fx.joinable({ id: 8003 }))
    const { onAcceptInvite, onDismissInvite } = renderNews({ invitations: [inv] })
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(onAcceptInvite).toHaveBeenCalledWith(inv)
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismissInvite).toHaveBeenCalledWith(inv)
  })

  it('busy invitation disables its action buttons', () => {
    const inv = invitation(14, fx.joinable({ id: 8004 }))
    renderNews({ invitations: [inv], inviteBusy: new Set([14]) })
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeDisabled()
  })

  it('waitlist action on a full invitation fires onJoinStandbyInvite', async () => {
    const inv = invitation(15, fx.full({ id: 8005 }))
    const { onJoinStandbyInvite } = renderNews({ invitations: [inv] })
    await userEvent.click(screen.getByRole('button', { name: 'Waitlist' }))
    expect(onJoinStandbyInvite).toHaveBeenCalledWith(inv)
  })

  it('standby-invited lesson shows Pending', () => {
    const sched = fx.full({ id: 8006, user_in_standby: 6008006 })
    renderNews({ invitations: [invitation(16, sched)] })
    expect(screen.getByRole('button', { name: 'Pending' })).toBeInTheDocument()
  })
})

describe('NewsPage — friend requests', () => {
  it('renders an incoming friend request with the display name', () => {
    renderNews({ friendRequests: [friendRequest()] })
    expect(screen.getByText('Ori L.')).toBeInTheDocument()
    expect(screen.getByText(/sent you a friend request/)).toBeInTheDocument()
  })

  it('shows initials when the requester has no image', () => {
    renderNews({ friendRequests: [friendRequest()] })
    expect(screen.getByText('OL')).toBeInTheDocument()
  })

  it('accept and dismiss fire the handlers with the request', async () => {
    const onAcceptFriendRequest = vi.fn()
    const onDismissFriendRequest = vi.fn()
    const req = friendRequest()
    renderNews({ friendRequests: [req], onAcceptFriendRequest, onDismissFriendRequest })
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(onAcceptFriendRequest).toHaveBeenCalledWith(req)
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss friend request' }))
    expect(onDismissFriendRequest).toHaveBeenCalledWith(req)
  })

  it('busy friend request disables its action buttons', () => {
    renderNews({ friendRequests: [friendRequest()], friendRequestBusy: new Set([31107208]) })
    expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dismiss friend request' })).toBeDisabled()
  })

  it('marks a fresh friend request with the fresh class', () => {
    renderNews({ friendRequests: [friendRequest()], freshFriendRequestIds: [31107208] })
    const card = screen.getByText(/sent you a friend request/).closest("[class*='bookingCard']")
    expect(card?.className).toMatch(/feedItemFresh/)
  })

  it('renders friend requests alongside legacy news', () => {
    renderNews({ messages: [newsItem(1, 'Pool closed Friday')], friendRequests: [friendRequest()] })
    expect(screen.getByText(/Pool closed Friday/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss news' })).toBeInTheDocument()
  })
})
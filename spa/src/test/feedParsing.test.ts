// Unit tests for the pure feed-parsing helpers (src/api/feed.ts).
// Fixtures are trimmed from the real HAR captures (2026-11-29 friend request,
// 2026-12-13 session) plus the optimistic boxMessage-news guess.
import { describe, it, expect } from 'vitest'
import {
  extractFeedFriendRequests,
  extractFeedBoxMessages,
  friendRequestRequesterId,
  friendRequestDisplayName,
} from '../api/feed'
import type { ArboxFeedResponse, ArboxFeedFriendRequest } from '../api/types'

const ME = 7448501
const REQUESTER = 2676924

// The friendRequest card exactly as the real API returned it (2026-11-29 HAR).
function friendRequestItem(over: Record<string, unknown> = {}): ArboxFeedFriendRequest {
  return {
    id: 31107208,
    users_id: ME,
    friend_connection_id: 330869,
    schedule_id: null,
    action: 'friendRequest',
    cardAction: 'friendRequest',
    swipeable: true,
    created_at: '2026-11-22T15:20:01.000000Z',
    friend_connection: {
      id: 330869,
      users_id: REQUESTER,
      friend_users_id: ME,
      status: 0,
      user: {
        id: REQUESTER, first_name: 'Nicol', last_name: 'B', full_name: 'Nicol B',
        full_name_shorten: 'Nicol B', image: null, is_user: true,
      },
    },
    ...over,
  } as ArboxFeedFriendRequest
}

function feedWithNotifications(items: unknown[]): ArboxFeedResponse {
  return {
    topPriority: { settings: { dots: true, cardType: 'single' }, items: [] },
    notifications: { settings: { dots: false, cardType: 'single' }, items },
  } as unknown as ArboxFeedResponse
}

describe('extractFeedFriendRequests', () => {
  it('extracts a pending request from the notifications section', () => {
    const reqs = extractFeedFriendRequests(feedWithNotifications([friendRequestItem()]))
    expect(reqs).toHaveLength(1)
    expect(reqs[0].id).toBe(31107208)
    expect(reqs[0].friend_connection?.status).toBe(0)
  })

  it('ignores approved requests (relation status !== 0)', () => {
    const approved = friendRequestItem({
      friend_connection: { ...friendRequestItem().friend_connection, status: 1 },
    })
    expect(extractFeedFriendRequests(feedWithNotifications([approved]))).toHaveLength(0)
  })

  it('ignores other card actions', () => {
    const items = [
      friendRequestItem({ action: 'scheduleInvitation' }),
      { id: 99, action: 'boxMessage' },
    ]
    expect(extractFeedFriendRequests(feedWithNotifications(items))).toHaveLength(0)
  })

  it('de-duplicates the same card appearing in two sections', () => {
    const item = friendRequestItem()
    const feed = {
      notifications: { items: [item] },
      topPriority: { items: [item] },
    } as unknown as ArboxFeedResponse
    expect(extractFeedFriendRequests(feed)).toHaveLength(1)
  })

  it('sorts newest first', () => {
    const older = friendRequestItem({ id: 1, created_at: '2026-01-01T00:00:00.000000Z' })
    const newer = friendRequestItem({ id: 2, created_at: '2026-11-22T15:20:01.000000Z' })
    const reqs = extractFeedFriendRequests(feedWithNotifications([older, newer]))
    expect(reqs.map(r => r.id)).toEqual([2, 1])
  })

  it('handles missing sections and empty feeds', () => {
    expect(extractFeedFriendRequests(null)).toEqual([])
    expect(extractFeedFriendRequests(undefined)).toEqual([])
    expect(extractFeedFriendRequests({})).toEqual([])
    expect(extractFeedFriendRequests({ notifications: { items: null } } as unknown as ArboxFeedResponse)).toEqual([])
  })
})

describe('extractFeedBoxMessages', () => {
  it('keeps the legacy flat boxMessage array', () => {
    const feed = { boxMessage: [{ id: 101, subject: 'a' }, { id: 102, subject: 'b' }] } as unknown as ArboxFeedResponse
    expect(extractFeedBoxMessages(feed).map(m => m.id)).toEqual([101, 102])
  })

  it('merges section items with action boxMessage (optimistic news guess)', () => {
    const feed = {
      boxMessage: [{ id: 101, subject: 'a' }],
      notifications: { items: [{ id: 104, action: 'boxMessage', subject: 'news' }] },
    } as unknown as ArboxFeedResponse
    expect(extractFeedBoxMessages(feed).map(m => m.id)).toEqual([101, 104])
  })

  it('de-duplicates by id across both sources', () => {
    const feed = {
      boxMessage: [{ id: 101, subject: 'a' }],
      notifications: { items: [{ id: 101, action: 'boxMessage', subject: 'dup' }] },
    } as unknown as ArboxFeedResponse
    const msgs = extractFeedBoxMessages(feed)
    expect(msgs).toHaveLength(1)
    expect(msgs[0].subject).toBe('a')
  })

  it('ignores non-boxMessage section items', () => {
    const feed = feedWithNotifications([friendRequestItem()])
    expect(extractFeedBoxMessages(feed)).toHaveLength(0)
  })
})

describe('friendRequestRequesterId', () => {
  it('prefers the embedded user when it is not us', () => {
    expect(friendRequestRequesterId(friendRequestItem(), ME)).toBe(REQUESTER)
  })

  it('falls back to the relation user ids when the embedded user is missing', () => {
    const req = { id: 1, friend_connection: { users_id: REQUESTER, friend_users_id: ME, status: 0 } } as unknown as ArboxFeedFriendRequest
    expect(friendRequestRequesterId(req, ME)).toBe(REQUESTER)
  })

  it('uses the embedded user when the current user id is unknown', () => {
    expect(friendRequestRequesterId(friendRequestItem())).toBe(REQUESTER)
  })

  it('returns the other side when the embedded user is us', () => {
    const req = {
      id: 1,
      friend_connection: {
        users_id: ME,
        friend_users_id: 99,
        user: { id: ME },
      },
    } as unknown as ArboxFeedFriendRequest
    expect(friendRequestRequesterId(req, ME)).toBe(99)
  })

  it('returns null when there is nothing to approve', () => {
    expect(friendRequestRequesterId({ id: 1 } as ArboxFeedFriendRequest)).toBeNull()
  })
})

describe('friendRequestDisplayName', () => {
  it('prefers full_name_shorten', () => {
    expect(friendRequestDisplayName(friendRequestItem())).toBe('Nicol B')
  })

  it('falls back to full_name', () => {
    const req = friendRequestItem({
      friend_connection: { ...friendRequestItem().friend_connection, user: { id: REQUESTER, full_name: 'Nicol Boris' } },
    })
    expect(friendRequestDisplayName(req)).toBe('Nicol Boris')
  })

  it('falls back to first + last name', () => {
    const req = friendRequestItem({
      friend_connection: { ...friendRequestItem().friend_connection, user: { id: REQUESTER, first_name: 'Nicol', last_name: 'B' } },
    })
    expect(friendRequestDisplayName(req)).toBe('Nicol B')
  })

  it('falls back to "Someone" when the user is missing', () => {
    expect(friendRequestDisplayName({ id: 1 } as ArboxFeedFriendRequest)).toBe('Someone')
  })
})
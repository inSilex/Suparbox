// Freshness bookkeeping for the News tab:
// - "fresh" content (unseen club news / not-yet-notified friend requests)
//   triggers the one-time auto-open of the News tab and the "new" animation;
// - once surfaced, ids are recorded as notified so the same item never
//   auto-opens the app again on a later launch;
// - dismissed news ids persist, and ids the backend no longer returns are
//   pruned from storage so it doesn't grow stale.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useFeed } from '../useFeed'
import { getNotifiedFeedIds, getSeenMessages } from '../../ui/storage'

const NOTIFIED_KEY = 'suparbox.feed.notified.v1'
const SEEN_KEY = 'suparbox.seen.messages.v1'

function newsMsg(id: number) {
  return { id, subject: `News ${id}`, box: { id: 1, name: 'Club' } } as any
}
function inviteItem(id: number) {
  return { id, action: 'scheduleInvitation', schedule_id: id + 1000 } as any
}
function mockClient(boxMessage: any[] = [], inviteItems: any[] = []) {
  return { feed: vi.fn(async () => ({ boxMessage, topPriority: { items: inviteItems } })) } as any
}

beforeEach(() => localStorage.clear())

describe('useFeed — freshness bookkeeping', () => {
  it('marks unseen news and invitations fresh on first fetch and records them as notified', async () => {
    const client = mockClient([newsMsg(101)], [inviteItem(301)])
    const { result } = renderHook(() => useFeed(client))
    await waitFor(() => expect(result.current.freshNewsIds).toEqual([101]))
    expect(result.current.freshInviteIds).toEqual([301])
    expect(getNotifiedFeedIds()).toEqual({ news: [101], invites: [301] })
  })

  it('does not treat already-notified items as fresh on a later launch', async () => {
    const client1 = mockClient([newsMsg(101)], [inviteItem(301)])
    const first = renderHook(() => useFeed(client1))
    await waitFor(() => expect(first.result.current.freshNewsIds).toEqual([101]))
    first.unmount()

    // Simulate the next app launch with the same feed content.
    const client2 = mockClient([newsMsg(101)], [inviteItem(301)])
    const second = renderHook(() => useFeed(client2))
    await waitFor(() => expect(second.result.current.feedMessages).toHaveLength(1))
    expect(second.result.current.freshNewsIds).toEqual([])
    expect(second.result.current.freshInviteIds).toEqual([])
  })

  it('excludes dismissed news from fresh content', async () => {
    localStorage.setItem(SEEN_KEY, JSON.stringify([101]))
    const client = mockClient([newsMsg(101), newsMsg(102)])
    const { result } = renderHook(() => useFeed(client))
    await waitFor(() => expect(result.current.feedMessages).toHaveLength(2))
    expect(result.current.freshNewsIds).toEqual([102])
    expect(getNotifiedFeedIds().news).toEqual([102])
  })

  it('dismissNews hides the item and persists the id', async () => {
    const client = mockClient([newsMsg(101)])
    const { result } = renderHook(() => useFeed(client))
    await waitFor(() => expect(result.current.feedMessages).toHaveLength(1))
    await act(async () => { result.current.onDismissNews(101) })
    expect(result.current.dismissedNewsIds).toEqual([101])
    expect(getSeenMessages()).toEqual([101])
  })

  it('prunes stored ids the backend no longer returns', async () => {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify({ news: [101, 999], invites: [301, 888] }))
    localStorage.setItem(SEEN_KEY, JSON.stringify([102, 777]))
    const client = mockClient([newsMsg(101), newsMsg(102)], [inviteItem(301)])
    const { result } = renderHook(() => useFeed(client))
    await waitFor(() => expect(result.current.feedMessages).toHaveLength(2))
    // 999/888/777 are gone from the feed → pruned; 101/301/102 still served → kept.
    expect(getNotifiedFeedIds()).toEqual({ news: [101], invites: [301] })
    expect(getSeenMessages()).toEqual([102])
  })

  it('?freshMock=1 treats everything as fresh and records nothing', async () => {
    window.history.replaceState({}, '', '/?freshMock=1')
    try {
      localStorage.setItem(NOTIFIED_KEY, JSON.stringify({ news: [101], invites: [301] }))
      const client = mockClient([newsMsg(101), newsMsg(102)], [inviteItem(301)])
      const { result } = renderHook(() => useFeed(client))
      await waitFor(() => expect(result.current.freshNewsIds).toEqual([101, 102]))
      expect(result.current.freshInviteIds).toEqual([301])
      // Nothing new recorded — the blink/auto-open replays on every reload.
      expect(getNotifiedFeedIds()).toEqual({ news: [101], invites: [301] })
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('?freshMock=1 still excludes dismissed news', async () => {
    window.history.replaceState({}, '', '/?freshMock=1')
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([101]))
      const client = mockClient([newsMsg(101), newsMsg(102)])
      const { result } = renderHook(() => useFeed(client))
      await waitFor(() => expect(result.current.feedMessages).toHaveLength(2))
      expect(result.current.freshNewsIds).toEqual([102])
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('keeps storage untouched when the feed fetch fails', async () => {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify({ news: [101], invites: [] }))
    const client = { feed: vi.fn(async () => { throw new Error('offline') }) } as any
    const { result } = renderHook(() => useFeed(client))
    await waitFor(() => expect(client.feed).toHaveBeenCalled())
    expect(getNotifiedFeedIds()).toEqual({ news: [101], invites: [] })
    expect(result.current.feedMessages).toEqual([])
  })
})
// Pure feed-parsing helpers.
//
// The current feed format (HAR 2026-11-29 / 2026-12-13) groups cards into
// `{settings, items[]}` sections. Friend requests arrive as `notifications`
// section items with action === 'friendRequest'. Club news is expected to
// arrive the same way with action === 'boxMessage' — an optimistic guess: the
// real API no longer returns the legacy flat `boxMessage` array at all, so we
// parse both shapes and merge them.
import type {
    ArboxBoxMessage,
    ArboxFeedResponse,
    ArboxFeedFriendRequest,
} from './types'

function feedSections(feed: ArboxFeedResponse | null | undefined): Array<Record<string, unknown>> {
    if (!feed) return []
    return [feed.notifications, feed.topPriority].filter(Boolean) as Array<Record<string, unknown>>
}

function sectionItems(feed: ArboxFeedResponse | null | undefined): Array<Record<string, any>> {
    const out: Array<Record<string, any>> = []
    for (const section of feedSections(feed)) {
        if (Array.isArray(section?.items)) out.push(...section.items)
    }
    return out
}

// Incoming friend-request cards. Only `action === 'friendRequest'` items whose
// embedded relation is still pending (status 0) are included — an approved
// card must never offer Accept again, even if the card-delete call failed.
export function extractFeedFriendRequests(feed: ArboxFeedResponse | null | undefined): ArboxFeedFriendRequest[] {
    const out: ArboxFeedFriendRequest[] = []
    const seen = new Set<number>()
    for (const item of sectionItems(feed)) {
        if (!item || item.action !== 'friendRequest') continue
        if (typeof item.id !== 'number' || seen.has(item.id)) continue
        const status = item.friend_connection?.status
        if (typeof status === 'number' && status !== 0) continue
        seen.add(item.id)
        out.push(item as ArboxFeedFriendRequest)
    }
    return out.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
}

// Club news: legacy flat `boxMessage` array merged with section items whose
// action is 'boxMessage' (the optimistic guess for where real news lives),
// de-duplicated by id.
export function extractFeedBoxMessages(feed: ArboxFeedResponse | null | undefined): ArboxBoxMessage[] {
    const out: ArboxBoxMessage[] = []
    const seen = new Set<number>()
    for (const msg of feed?.boxMessage ?? []) {
        if (typeof msg.id === 'number' && !seen.has(msg.id)) {
            seen.add(msg.id)
            out.push(msg)
        }
    }
    for (const item of sectionItems(feed)) {
        if (!item || item.action !== 'boxMessage') continue
        if (typeof item.id !== 'number' || seen.has(item.id)) continue
        seen.add(item.id)
        out.push(item as ArboxBoxMessage)
    }
    return out
}

// The requester is the side of the friend_connection that isn't us. The
// embedded `user` is the requester in both HAR captures; fall back to the
// relation's user ids when it's missing.
export function friendRequestRequesterId(req: ArboxFeedFriendRequest, currentUserId?: number): number | null {
    const fc = req.friend_connection
    const userId = fc?.user?.id
    if (typeof userId === 'number' && userId !== currentUserId) return userId
    if (fc) {
        if (typeof fc.users_id === 'number' && fc.users_id !== currentUserId) return fc.users_id
        if (typeof fc.friend_users_id === 'number' && fc.friend_users_id !== currentUserId) return fc.friend_users_id
    }
    return typeof userId === 'number' ? userId : null
}

export function friendRequestDisplayName(req: ArboxFeedFriendRequest): string {
    const user = req.friend_connection?.user
    return user?.full_name_shorten || user?.full_name ||
        [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'Someone'
}
import type { ArboxTokens } from '../api/arbox'
import { getAuthToken, saveAuthToken } from '../services/syncStorage'

const KEY = 'suparbox.tokens.v1'

export async function loadTokens(): Promise<ArboxTokens | null> {
  try {
    const dbToken = await getAuthToken()
    if (dbToken?.accessToken && dbToken?.refreshToken) return dbToken

    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<ArboxTokens>
    if (!v.accessToken || !v.refreshToken) return null
    await saveAuthToken(v as ArboxTokens)
    localStorage.removeItem(KEY)
    return v as ArboxTokens
  } catch {
    return null
  }
}

export async function saveTokens(tokens: ArboxTokens | null) {
  try {
    await saveAuthToken(tokens)
  } catch (e) {
    console.warn('[storage] Failed to save auth tokens:', e)
  }
}

export type LoginLockout = {
  lockoutUntil: number
  failureCount: number
}

const LOCKOUT_KEY = 'suparbox.login.lockout.v1'

export function getLoginLockout(): LoginLockout | null {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as LoginLockout
  } catch {
    return null
  }
}

export function setLoginLockout(lockout: LoginLockout | null) {
  try {
    if (!lockout) localStorage.removeItem(LOCKOUT_KEY)
    else localStorage.setItem(LOCKOUT_KEY, JSON.stringify(lockout))
  } catch (e) {
    console.warn('[storage] Failed to save login lockout:', e)
  }
}

// Ids of news items the user explicitly dismissed (the ✕ on the News tab).
// Historical note: this key used to be called "seen" — the meaning is the
// same, dismissed items simply stop being displayed.
const SEEN_MESSAGES_KEY = 'suparbox.seen.messages.v1'

export function getSeenMessages(): number[] {
  try {
    const raw = localStorage.getItem(SEEN_MESSAGES_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

export function saveSeenMessages(ids: number[]) {
  try {
    localStorage.setItem(SEEN_MESSAGES_KEY, JSON.stringify(ids))
  } catch (e) {
    console.warn('[storage] Failed to save seen messages:', e)
  }
}

// Feed item ids we have already surfaced to the user (they triggered the
// one-time auto-open of the News tab): club news and friend invitations.
// Prevents the same item from auto-opening the app or animating as "new"
// on every launch. Ids are pruned when the backend stops returning them.
const NOTIFIED_FEED_KEY = 'suparbox.feed.notified.v1'

export type NotifiedFeedIds = { news: number[]; invites: number[] }

export function getNotifiedFeedIds(): NotifiedFeedIds {
  try {
    const raw = localStorage.getItem(NOTIFIED_FEED_KEY)
    if (!raw) return { news: [], invites: [] }
    const parsed = JSON.parse(raw)
    return {
      news: Array.isArray(parsed?.news) ? parsed.news : [],
      invites: Array.isArray(parsed?.invites) ? parsed.invites : [],
    }
  } catch {
    return { news: [], invites: [] }
  }
}

export function saveNotifiedFeedIds(ids: NotifiedFeedIds) {
  try {
    localStorage.setItem(NOTIFIED_FEED_KEY, JSON.stringify(ids))
  } catch (e) {
    console.warn('[storage] Failed to save notified feed ids:', e)
  }
}

const FILTER_LOCATION_KEY = 'suparbox.filterLocationId'

export function getFilterLocationId(): number | null {
  try {
    const raw = localStorage.getItem(FILTER_LOCATION_KEY)
    if (!raw || raw === 'all') return null
    const parsed = parseInt(raw, 10)
    return isNaN(parsed) ? null : parsed
  } catch {
    return null
  }
}

export function saveFilterLocationId(id: number | null) {
  try {
    if (id === null) {
      localStorage.removeItem(FILTER_LOCATION_KEY)
    } else {
      localStorage.setItem(FILTER_LOCATION_KEY, String(id))
    }
  } catch (e) {
    console.warn('[storage] Failed to save filter location:', e)
  }
}

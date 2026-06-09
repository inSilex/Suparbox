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

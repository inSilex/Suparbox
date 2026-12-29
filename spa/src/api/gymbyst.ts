import type { GymbystWeekResponse } from '@shared/gymbyst'
import { startOfWeekLocal, toISODateLocalKey } from '../ui/WeekUtils'

// The gymbyst endpoint is served by the alarm worker (GET /gymbyst/workouts);
// the mock server also mirrors it for local development.
const GYMBYST_WORKER_URL = (import.meta.env.VITE_GYMBYST_WORKER_URL || '').trim().replace(/\/+$/, '')

/** True when this build knows where the gymbyst endpoint lives. */
export function gymbystConfigured(): boolean {
  return !!GYMBYST_WORKER_URL
}

// Retry policy for worker requests: a hung connection is aborted after
// GYMBYST_REQUEST_TIMEOUT_MS, and a failed week is retried at most
// GYMBYST_MAX_ATTEMPTS times, waiting GYMBYST_RETRY_DELAYS_MS[i] before
// attempt i+2. After the final failure the promise rejects (and the cache
// entry is dropped so a manual Retry starts fresh) — callers never spin on
// back-to-back failing requests.
export const GYMBYST_REQUEST_TIMEOUT_MS = 10_000
export const GYMBYST_MAX_ATTEMPTS = 3
export const GYMBYST_RETRY_DELAYS_MS = [1_000, 3_000]

/**
 * Pulls the public programming week containing `date` (defaults to today,
 * server-side). Throws on network/HTTP errors — the caller decides how to
 * surface them. Single attempt; see fetchGymbystWeekWithBackoff for the
 * retrying wrapper.
 */
export async function fetchGymbystWeek(date?: string): Promise<GymbystWeekResponse> {
  if (!GYMBYST_WORKER_URL) throw new Error('Gymbyst endpoint is not configured')
  const url = new URL('/gymbyst/workouts', GYMBYST_WORKER_URL)
  if (date) url.searchParams.set('date', date)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GYMBYST_REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url.toString(), { signal: controller.signal })
  } catch (err: unknown) {
    if (controller.signal.aborted) {
      throw new Error(`Gymbyst request timed out after ${GYMBYST_REQUEST_TIMEOUT_MS}ms`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new Error(`Gymbyst request failed with status ${res.status}`)
  return (await res.json()) as GymbystWeekResponse
}

/** fetchGymbystWeek with bounded backoff; rejects after the last attempt. */
export async function fetchGymbystWeekWithBackoff(date?: string): Promise<GymbystWeekResponse> {
  let lastError: unknown
  for (let attempt = 0; attempt < GYMBYST_MAX_ATTEMPTS; attempt++) {
    try {
      return await fetchGymbystWeek(date)
    } catch (err) {
      lastError = err
      const delay = GYMBYST_RETRY_DELAYS_MS[attempt]
      if (delay === undefined) break
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  throw lastError
}

// Loaded weeks and in-flight requests, keyed by the local Sunday that starts
// them. Shared by the Program tab hook and the Connections card, so a boot —
// or a toggle — costs one request per week, not one per consumer.
const weekCache = new Map<string, Promise<GymbystWeekResponse>>()

/** Test-only: drop the module-level week cache so tests stay independent. */
export function clearGymbystWeekCache(): void {
  weekCache.clear()
}

/**
 * The cached week containing `anchor`. Concurrent callers share the in-flight
 * request; failures are not cached, so Retry works.
 */
export function fetchGymbystWeekCached(anchor: Date): Promise<GymbystWeekResponse> {
  const weekKey = toISODateLocalKey(startOfWeekLocal(anchor))
  let pending = weekCache.get(weekKey)
  if (!pending) {
    pending = fetchGymbystWeekWithBackoff(toISODateLocalKey(anchor)).catch((err: unknown) => {
      weekCache.delete(weekKey)
      throw err
    })
    weekCache.set(weekKey, pending)
  }
  return pending
}

import type { GymbystWeekResponse } from '@shared/gymbyst'
import { startOfWeekLocal, toISODateLocalKey } from '../ui/WeekUtils'

// The gymbyst endpoint is served by the alarm worker (GET /gymbyst/workouts);
// the mock server also mirrors it for local development.
const GYMBYST_WORKER_URL = (import.meta.env.VITE_GYMBYST_WORKER_URL || '').trim().replace(/\/+$/, '')

/** True when this build knows where the gymbyst endpoint lives. */
export function gymbystConfigured(): boolean {
  return !!GYMBYST_WORKER_URL
}

/**
 * Pulls the public programming week containing `date` (defaults to today,
 * server-side). Throws on network/HTTP errors — the caller decides how to
 * surface them.
 */
export async function fetchGymbystWeek(date?: string): Promise<GymbystWeekResponse> {
  if (!GYMBYST_WORKER_URL) throw new Error('Gymbyst endpoint is not configured')
  const url = new URL('/gymbyst/workouts', GYMBYST_WORKER_URL)
  if (date) url.searchParams.set('date', date)
  const res = await fetch(url.toString())
  if (!res.ok) throw new Error(`Gymbyst request failed with status ${res.status}`)
  return (await res.json()) as GymbystWeekResponse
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
    pending = fetchGymbystWeek(toISODateLocalKey(anchor)).catch((err: unknown) => {
      weekCache.delete(weekKey)
      throw err
    })
    weekCache.set(weekKey, pending)
  }
  return pending
}

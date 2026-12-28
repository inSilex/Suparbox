import type { GymbystWeekResponse } from '@shared/gymbyst'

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

import type { GymbestWeekResponse } from '@shared/gymbest'

// The gymbest endpoint is served by the alarm worker (GET /gymbest/workouts);
// the mock server also mirrors it for local development.
const GYMBEST_WORKER_URL = (import.meta.env.VITE_GYMBEST_WORKER_URL || '').trim().replace(/\/+$/, '')

/** True when this build knows where the gymbest endpoint lives. */
export function gymbestConfigured(): boolean {
  return !!GYMBEST_WORKER_URL
}

/**
 * Pulls the public programming week containing `date` (defaults to today,
 * server-side). Throws on network/HTTP errors — the caller decides how to
 * surface them.
 */
export async function fetchGymbestWeek(date?: string): Promise<GymbestWeekResponse> {
  if (!GYMBEST_WORKER_URL) throw new Error('Gymbest endpoint is not configured')
  const url = new URL('/gymbest/workouts', GYMBEST_WORKER_URL)
  if (date) url.searchParams.set('date', date)
  const res = await fetch(url.toString())
  if (!res.ok) throw new Error(`Gymbest request failed with status ${res.status}`)
  return (await res.json()) as GymbestWeekResponse
}

import { useEffect, useMemo, useState } from 'react'
import type { GymbystWeekResponse, GymbystWorkout } from '@shared/gymbyst'
import { fetchGymbystWeekCached, gymbystConfigured } from '../api/gymbyst'
import { useGymbystConfig } from '../lib/gymbystConfig'

export interface GymbystProgramming {
  /** The stored enabled flag (the caller can decide whether to render). */
  enabled: boolean
  /** Workouts of the anchor's week, filtered by the chosen membership type. */
  workouts: GymbystWorkout[]
  /** Same workouts grouped by ISO date (YYYY-MM-DD), in response order. */
  byDay: Record<string, GymbystWorkout[]>
  loading: boolean
  /** Last fetch failure, if any; cleared on success/disable. */
  error: string | null
}

/**
 * The Gymbyst programming for the week containing `weekAnchor`, for the
 * schedule views. Stays inert (empty, no fetch) while the integration is
 * disabled; membership filtering is client-side, so changing the membership
 * in Connections re-renders without a new request. Weeks are cached in the
 * api layer — shared with the Connections card, so one request per week per
 * session. Errors are surfaced via `error` for the caller to render; the
 * Connections card shows its own.
 */
export function useGymbystProgramming(weekAnchor: Date): GymbystProgramming {
  const config = useGymbystConfig()
  const configured = gymbystConfigured()
  const [week, setWeek] = useState<GymbystWeekResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!config.enabled || !configured) {
      setWeek(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    fetchGymbystWeekCached(weekAnchor).then(
      (data) => {
        if (cancelled) return
        setWeek(data)
        setError(null)
        setLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setWeek(null)
        setError(err instanceof Error ? err.message : 'The request failed.')
        setLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [config.enabled, configured, weekAnchor])

  const workouts = useMemo(() => {
    const all = week?.workouts ?? []
    // No membership chosen yet: show nothing — the user must pick what's
    // relevant to them (there is deliberately no "all" fallback).
    if (!config.membershipTypeId) return []
    return all.filter((w) => w.membership_types.some((mt) => mt.id === config.membershipTypeId))
  }, [week, config.membershipTypeId])

  const byDay = useMemo(() => {
    const map: Record<string, GymbystWorkout[]> = {}
    for (const w of workouts) {
      if (!map[w.workout_date]) map[w.workout_date] = []
      map[w.workout_date].push(w)
    }
    return map
  }, [workouts])

  return { enabled: config.enabled, workouts, byDay, loading, error }
}

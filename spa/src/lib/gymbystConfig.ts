// Gymbyst connection config: whether the integration is enabled, and which
// membership type's groups to display (the client-side group filter). Off by
// default. Persisted in localStorage so the choice sticks across visits,
// like the theme and schedule view.
//
// Saves notify in-app subscribers (the schedule page reacts to the
// Connections toggle without a reload), so this doubles as a mini store.

import { useEffect, useState } from 'react'

export interface GymbystConfig {
  enabled: boolean
  /** Membership-type id to filter workouts by; null = nothing chosen yet (show nothing). */
  membershipTypeId: string | null
}

const GYMBYST_CONFIG_STORAGE_KEY = 'suparbox.gymbyst.v1'

/** The stored config; anything unrecognized (or storage blocked) means disabled. */
export function loadGymbystConfig(): GymbystConfig {
  try {
    const raw = localStorage.getItem(GYMBYST_CONFIG_STORAGE_KEY)
    if (!raw) return { enabled: false, membershipTypeId: null }
    const parsed = JSON.parse(raw) as Partial<GymbystConfig>
    return {
      enabled: parsed.enabled === true,
      membershipTypeId: typeof parsed.membershipTypeId === 'string' ? parsed.membershipTypeId : null,
    }
  } catch {
    return { enabled: false, membershipTypeId: null }
  }
}

export function saveGymbystConfig(config: GymbystConfig): void {
  try {
    localStorage.setItem(GYMBYST_CONFIG_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // Storage unavailable (private mode, blocked cookies) — the config
    // still applies for this session.
  }
  for (const listener of configListeners) listener()
}

const configListeners = new Set<() => void>()

/** Subscribe to config changes made in this tab (e.g. the Connections toggle). */
export function subscribeGymbystConfig(listener: () => void): () => void {
  configListeners.add(listener)
  return () => {
    configListeners.delete(listener)
  }
}

/** Reactive view of the config for components outside the Connections card. */
export function useGymbystConfig(): GymbystConfig {
  const [config, setConfig] = useState<GymbystConfig>(() => loadGymbystConfig())
  useEffect(() => subscribeGymbystConfig(() => setConfig(loadGymbystConfig())), [])
  return config
}

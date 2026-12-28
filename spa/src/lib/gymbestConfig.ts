// Gymbest connection config: whether the integration is enabled, and which
// membership type's groups to display (the client-side group filter). Off by
// default. Persisted in localStorage so the choice sticks across visits,
// like the theme and schedule view.

export interface GymbestConfig {
  enabled: boolean
  /** Membership-type id to filter groups by; null = no filter (all groups). */
  membershipTypeId: string | null
}

const GYMBEST_CONFIG_STORAGE_KEY = 'suparbox.gymbest.v1'

/** The stored config; anything unrecognized (or storage blocked) means disabled. */
export function loadGymbestConfig(): GymbestConfig {
  try {
    const raw = localStorage.getItem(GYMBEST_CONFIG_STORAGE_KEY)
    if (!raw) return { enabled: false, membershipTypeId: null }
    const parsed = JSON.parse(raw) as Partial<GymbestConfig>
    return {
      enabled: parsed.enabled === true,
      membershipTypeId: typeof parsed.membershipTypeId === 'string' ? parsed.membershipTypeId : null,
    }
  } catch {
    return { enabled: false, membershipTypeId: null }
  }
}

export function saveGymbestConfig(config: GymbestConfig): void {
  try {
    localStorage.setItem(GYMBEST_CONFIG_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // Storage unavailable (private mode, blocked cookies) — the config
    // still applies for this session.
  }
}

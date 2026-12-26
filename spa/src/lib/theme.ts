// Theme handling: a binary light/dark choice persisted in localStorage.
// On the very first visit the OS "prefers-color-scheme: dark" preference
// seeds the initial value; from then on the user's choice always wins —
// there is no "follow OS" mode to fall back to.
//
// The attribute is applied before first paint by the early inline script in
// index.html (which duplicates the storage key + seeding logic); the toggle
// in AppTabBar updates it at runtime.

export type ThemeMode = 'light' | 'dark'

const THEME_STORAGE_KEY = 'suparbox.theme.v1'

function prefersDark(): boolean {
  try {
    return (
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-color-scheme: dark)').matches
    )
  } catch {
    return false
  }
}

/** The stored choice, or null on a fresh install / when storage is blocked. */
export function loadStoredThemeMode(): ThemeMode | null {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    return raw === 'light' || raw === 'dark' ? raw : null
  } catch {
    return null
  }
}

/**
 * The theme to start on: the stored choice if there is one, otherwise the
 * OS preference (dark when the OS prefers dark, light otherwise).
 */
export function getInitialThemeMode(): ThemeMode {
  return loadStoredThemeMode() ?? (prefersDark() ? 'dark' : 'light')
}

export function toggleThemeMode(mode: ThemeMode): ThemeMode {
  return mode === 'dark' ? 'light' : 'dark'
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    // Storage unavailable (private mode, blocked cookies) — the toggle
    // still applies for this session.
  }
}

/** Reflects the mode on <html data-theme>, which the CSS variables key off. */
export function applyThemeMode(mode: ThemeMode): void {
  document.documentElement.setAttribute('data-theme', mode)
}

/** Action label for the toggle button (it flips the theme, it is not a state). */
export function themeModeLabel(mode: ThemeMode): string {
  return mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
}

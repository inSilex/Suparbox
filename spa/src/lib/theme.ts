/** Theme mode selection.
 *
 *  'auto' follows the OS preference (prefers-color-scheme); 'light'/'dark'
 *  force a theme. The choice is persisted in localStorage and reflected on
 *  <html data-theme="..."> — the CSS variables in global.css key off that
 *  attribute, and an early inline script in index.html applies the stored
 *  mode before first paint so there is no flash of the wrong theme.
 */
export type ThemeMode = 'auto' | 'light' | 'dark'

const KEY = 'suparbox.theme.v1'

const CYCLE: ThemeMode[] = ['auto', 'light', 'dark']

export function cycleThemeMode(mode: ThemeMode): ThemeMode {
  return CYCLE[(CYCLE.indexOf(mode) + 1) % CYCLE.length]
}

export function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(KEY)
    return raw === 'light' || raw === 'dark' ? raw : 'auto'
  } catch {
    return 'auto'
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    // 'auto' is the default: store nothing rather than an explicit value.
    if (mode === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, mode)
  } catch {
    // Private browsing etc. — the theme just won't persist across reloads.
  }
}

/** Reflect the mode on the document so the CSS variables switch. */
export function applyThemeMode(mode: ThemeMode): void {
  if (mode === 'auto') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', mode)
}

/** Human-readable label for the toggle (tooltip / screen reader). */
export function themeModeLabel(mode: ThemeMode): string {
  switch (mode) {
    case 'light': return 'Theme: light'
    case 'dark': return 'Theme: dark'
    default: return 'Theme: auto (follows system)'
  }
}
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  loadStoredThemeMode, getInitialThemeMode, toggleThemeMode, saveThemeMode, applyThemeMode, themeModeLabel,
} from '../lib/theme'

const KEY = 'suparbox.theme.v1'

// jsdom has no matchMedia; stub it per test to simulate the OS preference.
function stubMatchMedia(prefersDark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: prefersDark && query.includes('prefers-color-scheme: dark'),
    media: query,
  }))
}

describe('theme mode', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    vi.unstubAllGlobals()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('toggles between light and dark', () => {
    expect(toggleThemeMode('light')).toBe('dark')
    expect(toggleThemeMode('dark')).toBe('light')
  })

  it('has no stored choice on a fresh install', () => {
    expect(loadStoredThemeMode()).toBeNull()
  })

  it('ignores garbage in storage', () => {
    localStorage.setItem(KEY, 'sepia')
    expect(loadStoredThemeMode()).toBeNull()
  })

  it('seeds the initial theme from the OS preference', () => {
    stubMatchMedia(true)
    expect(getInitialThemeMode()).toBe('dark')
    stubMatchMedia(false)
    expect(getInitialThemeMode()).toBe('light')
  })

  it('falls back to light without matchMedia', () => {
    // jsdom default: no matchMedia at all.
    expect(getInitialThemeMode()).toBe('light')
  })

  it('a stored choice wins over the OS preference', () => {
    stubMatchMedia(true)
    saveThemeMode('light')
    expect(getInitialThemeMode()).toBe('light')
    saveThemeMode('dark')
    stubMatchMedia(false)
    expect(getInitialThemeMode()).toBe('dark')
  })

  it('round-trips the choice through storage', () => {
    saveThemeMode('light')
    expect(loadStoredThemeMode()).toBe('light')
    expect(localStorage.getItem(KEY)).toBe('light')
    saveThemeMode('dark')
    expect(loadStoredThemeMode()).toBe('dark')
  })

  it('reflects the mode on <html data-theme>', () => {
    applyThemeMode('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    applyThemeMode('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('labels the toggle with the action it performs', () => {
    expect(themeModeLabel('light')).toBe('Switch to dark theme')
    expect(themeModeLabel('dark')).toBe('Switch to light theme')
  })
})

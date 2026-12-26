import { describe, it, expect, beforeEach } from 'vitest'
import {
  cycleThemeMode, loadThemeMode, saveThemeMode, applyThemeMode, themeModeLabel,
} from '../lib/theme'

const KEY = 'suparbox.theme.v1'

describe('theme mode', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('cycles auto → light → dark → auto', () => {
    expect(cycleThemeMode('auto')).toBe('light')
    expect(cycleThemeMode('light')).toBe('dark')
    expect(cycleThemeMode('dark')).toBe('auto')
  })

  it('defaults to auto when nothing is stored', () => {
    expect(loadThemeMode()).toBe('auto')
  })

  it('round-trips explicit choices', () => {
    saveThemeMode('light')
    expect(loadThemeMode()).toBe('light')
    saveThemeMode('dark')
    expect(loadThemeMode()).toBe('dark')
  })

  it("stores nothing for auto (it's the default)", () => {
    saveThemeMode('light')
    saveThemeMode('auto')
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(loadThemeMode()).toBe('auto')
  })

  it('ignores garbage in storage', () => {
    localStorage.setItem(KEY, 'sepia')
    expect(loadThemeMode()).toBe('auto')
  })

  it('reflects the mode on <html data-theme>', () => {
    applyThemeMode('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    applyThemeMode('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    applyThemeMode('auto')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  })

  it('labels each mode for the toggle', () => {
    expect(themeModeLabel('auto')).toMatch(/auto/i)
    expect(themeModeLabel('light')).toBe('Theme: light')
    expect(themeModeLabel('dark')).toBe('Theme: dark')
  })
})
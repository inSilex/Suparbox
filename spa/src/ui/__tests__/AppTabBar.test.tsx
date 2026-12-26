import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AppTabBar } from '../AppTabBar'

const KEY = 'suparbox.theme.v1'

const baseProps = {
  activeTab: 'schedule' as const,
  setActiveTab: () => {},
  userClassesLoaded: true,
  boxesId: 1,
  fetchUserClasses: async () => [],
}

describe('AppTabBar theme toggle', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    vi.unstubAllGlobals()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('starts light when the OS has no dark preference (jsdom default)', () => {
    render(<AppTabBar {...baseProps} />)
    expect(screen.getByRole('button', { name: /switch to dark theme/i })).toBeInTheDocument()
  })

  it('seeds dark on a first visit when the OS prefers dark', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-color-scheme: dark'),
      media: query,
    }))
    render(<AppTabBar {...baseProps} />)
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeInTheDocument()
  })

  it('toggles light → dark → light, applying and persisting each step', () => {
    render(<AppTabBar {...baseProps} />)
    const btn = () => screen.getByRole('button', { name: /switch to (dark|light) theme/i })

    fireEvent.click(btn())
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem(KEY)).toBe('dark')

    fireEvent.click(btn())
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem(KEY)).toBe('light')
  })

  it('restores the stored choice on mount', () => {
    localStorage.setItem(KEY, 'dark')
    render(<AppTabBar {...baseProps} />)
    // The toggle reflects the stored mode; the attribute itself is applied
    // before paint by the early script in index.html (not by React).
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeInTheDocument()
  })
})

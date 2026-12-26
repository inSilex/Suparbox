import { describe, it, expect, beforeEach } from 'vitest'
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
  })

  it('starts in auto mode and leaves the OS preference in charge', () => {
    render(<AppTabBar {...baseProps} />)
    expect(screen.getByRole('button', { name: /theme: auto/i })).toBeInTheDocument()
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  })

  it('cycles auto → light → dark, applying and persisting each step', () => {
    render(<AppTabBar {...baseProps} />)
    const btn = () => screen.getByRole('button', { name: /theme:/i })

    fireEvent.click(btn())
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem(KEY)).toBe('light')

    fireEvent.click(btn())
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem(KEY)).toBe('dark')

    fireEvent.click(btn())
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('restores the stored choice on mount', () => {
    localStorage.setItem(KEY, 'dark')
    render(<AppTabBar {...baseProps} />)
    // The toggle shows the stored mode; the attribute itself is applied
    // before paint by the early script in index.html (not by React).
    expect(screen.getByRole('button', { name: /theme: dark/i })).toBeInTheDocument()
  })
})
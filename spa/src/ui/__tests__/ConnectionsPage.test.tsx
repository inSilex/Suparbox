import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { GymbystWeekResponse } from '@shared/gymbyst'
import { ConnectionsPage, GymbystService } from '../ConnectionsPage'

function renderConnections(props: Record<string, unknown> = {}) {
  return render(<ConnectionsPage {...props} />)
}

describe('ConnectionsPage — Google Calendar service card', () => {
  it('shows the service with a gray Disconnected status by default', () => {
    const { container } = renderConnections()
    expect(screen.getByText('Google Calendar')).toBeInTheDocument()
    expect(screen.getByText('Disconnected')).toBeInTheDocument()
    // Green would promise a live connection — disconnected must be gray.
    const dot = container.querySelector('[class*="statusDot"]')
    expect(dot).toHaveStyle({ backgroundColor: 'rgb(156, 163, 175)' })
  })

  it('shows a green dot when connected and red on error', () => {
    const { container, rerender } = render(<ConnectionsPage googleConnected />)
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(container.querySelector('[class*="statusDot"]')).toHaveStyle({ backgroundColor: 'rgb(34, 197, 94)' })

    rerender(<ConnectionsPage googleConnected syncStatus="error" />)
    expect(screen.getByText('Error')).toBeInTheDocument()
    expect(container.querySelector('[class*="statusDot"]')).toHaveStyle({ backgroundColor: 'rgb(239, 68, 68)' })
  })

  it('expands the card to reveal the connect action', async () => {
    const onConnect = vi.fn()
    renderConnections({ onConnectGoogle: onConnect })

    // Collapsed by default: no body, no actions.
    expect(screen.queryByText(/Automatically sync your Arbox bookings/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByTitle('Show details'))
    expect(screen.getByText(/Automatically sync your Arbox bookings/)).toBeInTheDocument()
    // The old "you need to connect first" warning is gone — the Connect
    // button already says what to do.
    expect(screen.queryByText(/need to connect your Google account/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Connect Google' }))
    expect(onConnect).toHaveBeenCalled()
  })

  it('collapses again from the expanded state', async () => {
    renderConnections({ onConnectGoogle: vi.fn() })
    await userEvent.click(screen.getByTitle('Show details'))
    expect(screen.getByText(/Automatically sync your Arbox bookings/)).toBeInTheDocument()
    await userEvent.click(screen.getByTitle('Collapse'))
    expect(screen.queryByText(/Automatically sync your Arbox bookings/)).not.toBeInTheDocument()
  })

  it('shows the expired-session alert with Reconnect/Dismiss when sync errors, auto-expanding the card', async () => {
    const onConnect = vi.fn()
    const onDismiss = vi.fn()
    renderConnections({ googleConnected: true, syncStatus: 'error', onConnectGoogle: onConnect, onDismissSyncError: onDismiss })

    // The card is collapsed by default, but an error forces it open.
    expect(screen.getByText(/Automatically sync your Arbox bookings/)).toBeInTheDocument()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/Google Calendar sync failed/i)

    // The alert replaces the connect affordances in the error state —
    // no separate Connect button.
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Reconnect' }))
    expect(onConnect).toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalled()
  })

  it('shows the connected controls when connected', async () => {
    const onManualSync = vi.fn()
    const onDisconnect = vi.fn()
    renderConnections({ googleConnected: true, onManualSync, onCancelSync: onDisconnect, onToggleSyncOnLaunch: vi.fn() })
    await userEvent.click(screen.getByTitle('Show details'))

    expect(screen.getByRole('button', { name: 'Sync now' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect Google Calendar' })).toBeInTheDocument()
    expect(screen.getByText('Sync on launch')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }))
    expect(onManualSync).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Calendar' }))
    expect(onDisconnect).toHaveBeenCalled()
  })

  it('expands the card right after a successful connection', () => {
    // syncJustConnected (set on the OAuth return) must expand the card so
    // the Connected state and the controls are visible without extra clicks.
    renderConnections({ googleConnected: true, syncJustConnected: true, onManualSync: vi.fn() })
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeInTheDocument()
  })

  it('shows an inline config note instead of the Connect button when Google is not configured', async () => {
    renderConnections({ googleConfigured: false })
    await userEvent.click(screen.getByTitle('Show details'))

    expect(screen.getByText(/not configured for this environment/)).toBeInTheDocument()
    // No connect affordance — nothing the user can act on, so no button.
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument()
  })

  it('lists the Gymbyst card alongside the Google one', () => {
    renderConnections()
    expect(screen.getByText('Gymbyst Programming')).toBeInTheDocument()
    expect(screen.getByText('Display workouts in supported gyms')).toBeInTheDocument()
  })
})

const GYMBYST_WEEK: GymbystWeekResponse = {
  week_start: '2026-12-27',
  week_end: '2027-01-02',
  workouts: [
    {
      workout_date: '2026-12-27',
      group_name: 'WOD',
      group_color: '#EF4444',
      group_description: 'Functional training',
      membership_types: [
        { id: 'mt-downtown', name: 'Downtown' },
        { id: 'mt-haifa', name: 'Haifa' },
      ],
      name: 'WOD',
      description: 'EMOM 20: 10 wall balls, 10 push-press',
    },
    {
      workout_date: '2026-12-28',
      group_name: 'Strength',
      group_color: '#3B82F6',
      group_description: '',
      membership_types: [{ id: 'mt-downtown', name: 'Downtown' }],
      name: '',
      description: 'Back squat 5x5',
    },
  ],
}

describe('ConnectionsPage — Gymbyst programming card', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('is disabled by default and explains what it does', async () => {
    render(<GymbystService configured fetchWeek={vi.fn().mockResolvedValue(GYMBYST_WEEK)} />)
    expect(screen.getByText('Disabled')).toBeInTheDocument()

    await userEvent.click(screen.getByTitle('Show Gymbyst details'))
    expect(screen.getByText(/workout programming published by supported gyms/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Enable Gymbyst programming')).not.toBeChecked()
  })

  it('pulls the current week when enabled and offers the deduped membership selector', async () => {
    const fetchWeek = vi.fn().mockResolvedValue(GYMBYST_WEEK)
    render(<GymbystService configured fetchWeek={fetchWeek} />)
    await userEvent.click(screen.getByTitle('Show Gymbyst details'))
    await userEvent.click(screen.getByLabelText('Enable Gymbyst programming'))

    // Enabling pulls the week — this proves the endpoint works.
    expect(fetchWeek).toHaveBeenCalled()
    expect(await screen.findByText(/2 workouts published for Dec 27 – Jan 2/)).toBeInTheDocument()

    // Options: a disabled placeholder — there is deliberately no "all"
    // fallback — plus the distinct membership types (mt-downtown appears on
    // both workouts but must be listed once).
    const select = screen.getByLabelText(/Show groups for/i) as HTMLSelectElement
    const options = within(select).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['Select a membership', 'Downtown', 'Haifa'])
  })

  it('persists the membership choice and restores it on the next visit', async () => {
    const fetchWeek = vi.fn().mockResolvedValue(GYMBYST_WEEK)
    const { unmount } = render(<GymbystService configured fetchWeek={fetchWeek} />)
    await userEvent.click(screen.getByTitle('Show Gymbyst details'))
    await userEvent.click(screen.getByLabelText('Enable Gymbyst programming'))
    await screen.findByText(/2 workouts published/)

    await userEvent.selectOptions(screen.getByLabelText(/Show groups for/i), 'mt-haifa')
    expect(JSON.parse(localStorage.getItem('suparbox.gymbyst.v1')!)).toEqual({
      enabled: true,
      membershipTypeId: 'mt-haifa',
    })

    // A fresh visit: the config is restored, which re-pulls the week.
    unmount()
    localStorage.clear()
    localStorage.setItem('suparbox.gymbyst.v1', JSON.stringify({ enabled: true, membershipTypeId: 'mt-haifa' }))
    render(<GymbystService configured fetchWeek={fetchWeek} />)
    expect(await screen.findByText('Enabled')).toBeInTheDocument()
    await userEvent.click(screen.getByTitle('Show Gymbyst details'))
    expect(screen.getByLabelText(/Show groups for/i)).toHaveValue('mt-haifa')
  })

  it('shows an error alert with Retry when the request fails', async () => {
    const fetchWeek = vi.fn().mockRejectedValue(new Error('Gymbyst request failed with status 500'))
    render(<GymbystService configured fetchWeek={fetchWeek} />)
    await userEvent.click(screen.getByTitle('Show Gymbyst details'))
    await userEvent.click(screen.getByLabelText('Enable Gymbyst programming'))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/Gymbyst request failed with status 500/)).toBeInTheDocument()
    expect(screen.getByText('Error')).toBeInTheDocument()

    // Retry re-runs the request.
    fetchWeek.mockResolvedValue(GYMBYST_WEEK)
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/2 workouts published/)).toBeInTheDocument()
  })

  it('notes the missing configuration when no endpoint is compiled in', async () => {
    render(<GymbystService configured={false} />)
    await userEvent.click(screen.getByTitle('Show Gymbyst details'))

    expect(screen.getByText(/VITE_GYMBYST_WORKER_URL/)).toBeInTheDocument()
    // Nothing to act on without an endpoint — no toggle either.
    expect(screen.queryByLabelText('Enable Gymbyst programming')).not.toBeInTheDocument()
  })
})
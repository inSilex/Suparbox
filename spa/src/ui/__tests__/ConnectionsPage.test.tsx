import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConnectionsPage } from '../ConnectionsPage'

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
    expect(screen.getByText(/need to connect your Google account/)).toBeInTheDocument()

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
    // no "need to connect" note, no separate Connect button.
    expect(screen.queryByText(/need to connect your Google account/)).not.toBeInTheDocument()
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
    // No connect affordance — nothing the user can act on, so no button
    // and no "need to connect" note either.
    expect(screen.queryByRole('button', { name: 'Connect Google' })).not.toBeInTheDocument()
    expect(screen.queryByText(/need to connect your Google account/)).not.toBeInTheDocument()
  })
})
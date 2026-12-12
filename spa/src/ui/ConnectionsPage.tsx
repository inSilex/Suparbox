import { useEffect, useState } from 'react'
import layoutStyles from '../styles/layout.module.css'
import connectionsStyles from '../styles/connections.module.css'
import componentStyles from '../styles/components.module.css'

/**
 * The Connections tab lists every external service the app can integrate
 * with. Each service is rendered as a self-contained card (header with a
 * status indicator + expandable body with its controls), so new services
 * can be added as sibling cards without touching the existing ones.
 */
export function ConnectionsPage(props: {
  googleConnected?: boolean
  googleConfigured?: boolean
  onConnectGoogle?: () => void
  onManualSync?: () => void
  onCancelSync?: () => void
  syncStatus?: 'idle' | 'syncing' | 'error' | 'connected'
  syncBusy?: boolean
  syncCompleteAt?: number | null
  syncOnLaunch?: boolean
  onToggleSyncOnLaunch?: () => void
  onDismissSyncError?: () => void
  /** True right after a successful Google connection (OAuth return): the
   *  card expands so the Connected state and controls are visible. */
  syncJustConnected?: boolean
}) {
  const {
    googleConnected, googleConfigured = true, onConnectGoogle, onManualSync, onCancelSync,
    syncStatus, syncBusy, syncCompleteAt, syncOnLaunch, onToggleSyncOnLaunch,
    onDismissSyncError, syncJustConnected
  } = props

  return (
    <div className={`${layoutStyles.page} ${connectionsStyles.connectionsPage}`}>
      <div className={connectionsStyles.connectionsHeader}>
        <h2 className={connectionsStyles.connectionsTitle}>Connections</h2>
        <p className={connectionsStyles.connectionsSubtitle}>
          Connect external services to sync your data with them.
        </p>
      </div>

      <div className={connectionsStyles.serviceList}>
        <GoogleCalendarService
          connected={!!googleConnected}
          configured={googleConfigured}
          onConnect={onConnectGoogle}
          onManualSync={onManualSync}
          onDisconnect={onCancelSync}
          syncStatus={syncStatus}
          syncBusy={!!syncBusy}
          syncCompleteAt={syncCompleteAt}
          syncOnLaunch={syncOnLaunch}
          onToggleSyncOnLaunch={onToggleSyncOnLaunch}
          onDismissSyncError={onDismissSyncError}
          justConnected={!!syncJustConnected}
        />
        {/* Future external services get their own card here. */}
      </div>
    </div>
  )
}

interface ServiceStatus {
  label: string
  color: string
  pulse?: boolean
}

/**
 * Google Calendar service card. The status dot in the header reflects the
 * real connection state — gray when disconnected (green would promise a
 * live connection), amber while syncing, red on error, green when connected.
 */
function GoogleCalendarService({
  connected, configured, onConnect, onManualSync, onDisconnect,
  syncStatus, syncBusy, syncCompleteAt, syncOnLaunch, onToggleSyncOnLaunch,
  onDismissSyncError, justConnected
}: {
  connected: boolean
  configured: boolean
  onConnect?: () => void
  onManualSync?: () => void
  onDisconnect?: () => void
  syncStatus?: 'idle' | 'syncing' | 'error' | 'connected'
  syncBusy: boolean
  syncCompleteAt?: number | null
  syncOnLaunch?: boolean
  onToggleSyncOnLaunch?: () => void
  onDismissSyncError?: () => void
  justConnected: boolean
}) {
  const [collapsedPref, setCollapsedPref] = useState(true)

  // A fresh successful connection (OAuth return) expands the card so the
  // user immediately sees the Connected state and the sync controls.
  useEffect(() => {
    if (justConnected) setCollapsedPref(false)
  }, [justConnected])

  // A sync error must be visible: ignore the collapsed preference while the
  // service is in the error state, so the user always sees the explanation
  // and the Reconnect / Dismiss options.
  const collapsed = collapsedPref && syncStatus !== 'error'

  const showSyncComplete = syncCompleteAt != null && Date.now() - syncCompleteAt < 5000

  const status: ServiceStatus = !connected
    ? { label: 'Disconnected', color: '#9ca3af' }
    : syncBusy
      ? { label: 'Syncing...', color: '#f59e0b', pulse: true }
      : syncStatus === 'error'
        ? { label: 'Error', color: '#ef4444' }
        : showSyncComplete
          ? { label: 'Sync complete', color: '#22c55e' }
          : { label: 'Connected', color: '#22c55e' }

  return (
    <div className={connectionsStyles.serviceCard}>
      <div className={connectionsStyles.serviceCardHeader}>
        <svg className={connectionsStyles.serviceIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
          <line x1="16" y1="2" x2="16" y2="6"/>
          <line x1="8" y1="2" x2="8" y2="6"/>
          <line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
        <div className={connectionsStyles.serviceIdentity}>
          <h3 className={connectionsStyles.serviceName}>Google Calendar</h3>
          <p className={connectionsStyles.serviceTagline}>Sync your Arbox bookings as calendar events</p>
        </div>
        <div className={connectionsStyles.serviceStatus}>
          <span
            className={`${connectionsStyles.statusDot} ${status.pulse ? connectionsStyles.statusDotPulse : ''}`}
            style={{ backgroundColor: status.color }}
          ></span>
          {status.label}
        </div>
        <button
          className={connectionsStyles.serviceToggle}
          onClick={() => setCollapsedPref(!collapsedPref)}
          title={collapsed ? 'Show details' : 'Collapse'}
          aria-expanded={!collapsed}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {collapsed ? (
              <polyline points="6 9 12 15 18 9"/>
            ) : (
              <polyline points="18 15 12 9 6 15"/>
            )}
          </svg>
        </button>
      </div>

      {!collapsed && (
        <div className={connectionsStyles.serviceBody}>
          <p className={connectionsStyles.serviceDetails}>
            Automatically sync your Arbox bookings to Google Calendar. Upcoming sessions will
            appear as calendar events, and cancelled classes will be removed.
          </p>
          {!connected && syncStatus !== 'error' && configured && (
            <p className={connectionsStyles.syncNote}>
              You need to connect your Google account first before any syncing can happen.
            </p>
          )}
          {syncStatus === 'error' && (
            <div className={connectionsStyles.syncAlert} role="alert">
              <p className={connectionsStyles.syncAlertText}>
                Google Calendar sync failed — your Google session may have expired or been
                revoked. Reconnect to resume syncing, or dismiss to permanently clear the
                stored credentials (the error will not come back until you reconnect).
              </p>
              <div className={connectionsStyles.syncAlertActions}>
                {onConnect && (
                  <button
                    className={`${componentStyles.btn} ${connectionsStyles.btnConnect}`}
                    onClick={onConnect}
                  >
                    Reconnect
                  </button>
                )}
                {onDismissSyncError && (
                  <button
                    className={`${componentStyles.btn} ${componentStyles.btnGhost}`}
                    onClick={onDismissSyncError}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          <div className={connectionsStyles.serviceActions}>
            {!connected ? (
              !configured ? (
                // No credentials compiled in: a deployment problem, not
                // something the user can act on — inform inline, no toast.
                <p className={connectionsStyles.syncConfigNote}>
                  Google Calendar sync is not configured for this environment.
                  {' '}Set <code>VITE_GOOGLE_CLIENT_ID</code> / <code>VITE_GOOGLE_CLIENT_SECRET</code> to enable it.
                </p>
              ) : (
                // In the error state the alert above owns the actions
                // (Reconnect / Dismiss) — no separate Connect button.
                syncStatus !== 'error' && (
                  <button
                    className={`${componentStyles.btn} ${connectionsStyles.btnConnect}`}
                    onClick={onConnect}
                  >
                    Connect Google
                  </button>
                )
              )
            ) : (
              <>
                {!syncOnLaunch && onManualSync && (
                  <button
                    className={`${componentStyles.btn} ${connectionsStyles.btnGreen}`}
                    disabled={syncBusy}
                    onClick={onManualSync}
                  >
                    {syncBusy ? (
                      <>
                        <svg className={componentStyles.spinner} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 12a9 9 0 11-6.219-8.56"/>
                        </svg>
                        Syncing...
                      </>
                    ) : (
                      <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M 1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>
                        </svg>
                        Sync now
                      </>
                    )}
                  </button>
                )}
                {onDisconnect && (
                  <button
                    className={`${componentStyles.btn} ${connectionsStyles.btnDisconnect}`}
                    onClick={onDisconnect}
                  >
                    Disconnect Google Calendar
                  </button>
                )}
                {onToggleSyncOnLaunch && (
                  <label className={`${componentStyles.label} ${connectionsStyles.customCheckbox}`}>
                    <input
                      type="checkbox"
                      checked={syncOnLaunch ?? false}
                      onChange={onToggleSyncOnLaunch}
                    />
                    <span>Sync on launch</span>
                  </label>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
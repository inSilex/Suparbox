import { useState } from 'react'
import tabBarStyles from '../styles/tabs.module.css'
import type { ArboxLesson } from '../api/arbox'
import {
  applyThemeMode, getInitialThemeMode, saveThemeMode, themeModeLabel, toggleThemeMode,
  type ThemeMode,
} from '../lib/theme'
import { scheduleViewLabel, type ScheduleView } from '../lib/scheduleView'
import { useGymbystConfig } from '../lib/gymbystConfig'

export type AppTab = 'schedule' | 'bookings' | 'gymbyst' | 'connections' | 'news'

interface AppTabBarProps {
  activeTab: AppTab
  setActiveTab: (tab: AppTab) => void
  userClassesLoaded: boolean
  boxesId: number | null
  fetchUserClasses: (id: number) => Promise<ArboxLesson[]>
  syncCompleteAt?: number | null
  inviteCount?: number
  /** Current schedule layout; the toggle (Schedule tab only) flips week <-> single-day. */
  scheduleView?: ScheduleView
  onScheduleViewToggle?: () => void
}

/** Icon for the current theme mode: sun = light, moon = dark. */
function ThemeIcon({ mode }: { mode: ThemeMode }) {
  const svgProps = {
    width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  }
  if (mode === 'light') {
    return (
      <svg {...svgProps}>
        <circle cx="12" cy="12" r="4" />
        <line x1="12" y1="2" x2="12" y2="4" />
        <line x1="12" y1="20" x2="12" y2="22" />
        <line x1="4.93" y1="4.93" x2="6.34" y2="6.34" />
        <line x1="17.66" y1="17.66" x2="19.07" y2="19.07" />
        <line x1="2" y1="12" x2="4" y2="12" />
        <line x1="20" y1="12" x2="22" y2="12" />
        <line x1="4.93" y1="19.07" x2="6.34" y2="17.66" />
        <line x1="17.66" y1="6.34" x2="19.07" y2="4.93" />
      </svg>
    )
  }
  return (
    <svg {...svgProps}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </svg>
  )
}

/** Icon for the schedule view toggle, mirroring the theme icon's convention:
 *  it shows the CURRENT view — columns for the week grid, a single column
 *  for the one-day layout. */
function ScheduleViewIcon({ view }: { view: ScheduleView }) {
  const svgProps = {
    width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  }
  if (view === 'week') {
    return (
      <svg {...svgProps}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <line x1="9" y1="3" x2="9" y2="21" />
        <line x1="15" y1="3" x2="15" y2="21" />
      </svg>
    )
  }
  return (
    <svg {...svgProps}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <rect x="9.5" y="6.5" width="5" height="11" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function AppTabBar({ 
  activeTab, 
  setActiveTab, 
  userClassesLoaded, 
  boxesId, 
  fetchUserClasses,
  syncCompleteAt,
  inviteCount,
  scheduleView,
  onScheduleViewToggle
}: AppTabBarProps) {
  const showCheck = syncCompleteAt && (Date.now() - syncCompleteAt < 5000)
  // The Program tab exists only while the integration is configured; it
  // collapses out of the bar otherwise.
  const { enabled: gymbystEnabled } = useGymbystConfig()

  // Light/dark only. On the very first visit the OS dark preference seeds the
  // initial value; from then on the persisted choice always wins. index.html
  // applies the same value before first paint, so there is no theme flash.
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getInitialThemeMode())
  const handleThemeToggle = () => {
    const next = toggleThemeMode(themeMode)
    setThemeMode(next)
    saveThemeMode(next)
    applyThemeMode(next)
  }

  return (
    <div className={tabBarStyles.tabBar}>
      <div className={tabBarStyles.tabBarInner}>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'schedule' ? tabBarStyles.tabBtnActive : ''}`}
          aria-current={activeTab === 'schedule' ? 'page' : undefined}
          aria-label="Schedule"
          onClick={() => setActiveTab('schedule')}
        >
          <svg className={tabBarStyles.tabIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
            <line x1="16" y1="2" x2="16" y2="6"/>
            <line x1="8" y1="2" x2="8" y2="6"/>
            <line x1="3" y1="10" x2="21" y2="10"/>
          </svg>
          <span className={tabBarStyles.tabLabel}>Schedule</span>
        </button>
        <div className={`${tabBarStyles.tabCollapse} ${gymbystEnabled ? '' : tabBarStyles.tabCollapseHidden}`}>
          <div className={tabBarStyles.tabCollapseInner}>
            <button
              className={`${tabBarStyles.tabBtn} ${activeTab === 'gymbyst' ? tabBarStyles.tabBtnActive : ''}`}
              aria-current={activeTab === 'gymbyst' ? 'page' : undefined}
              aria-label="Program"
              onClick={() => setActiveTab('gymbyst')}
            >
              <svg className={tabBarStyles.tabIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {/* Barbell */}
                <path d="M6.5 6.5v11"/>
                <path d="M17.5 6.5v11"/>
                <path d="M3 9.5v5"/>
                <path d="M21 9.5v5"/>
                <path d="M6.5 12h11"/>
              </svg>
              <span className={tabBarStyles.tabLabel}>Program</span>
            </button>
          </div>
        </div>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'bookings' ? tabBarStyles.tabBtnActive : ''}`}
          aria-current={activeTab === 'bookings' ? 'page' : undefined}
          aria-label="Bookings"
          onClick={() => {
            setActiveTab('bookings')
            if (!userClassesLoaded && boxesId) {
              fetchUserClasses(boxesId)
            }
          }}
        >
          <svg className={tabBarStyles.tabIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/>
            <path d="M13 5v2"/>
            <path d="M13 11v2"/>
            <path d="M13 17v2"/>
          </svg>
          <span className={tabBarStyles.tabLabel}>Bookings</span>
        </button>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'news' ? tabBarStyles.tabBtnActive : ''} ${inviteCount ? tabBarStyles.tabBtnHasUnread : ''}`}
          aria-current={activeTab === 'news' ? 'page' : undefined}
          aria-label={inviteCount ? `News, ${inviteCount} friend requests` : 'News'}
          onClick={() => setActiveTab('news')}
        >
          <svg className={tabBarStyles.tabIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/>
            <path d="M18 14h-8"/>
            <path d="M15 18h-5"/>
            <path d="M10 6h8v4h-8V6Z"/>
          </svg>
          {/* The badge counts friend requests (invitations) only — those need
              user action, so they stay visible until acted on. News is
              informational and auto-surfaces once; it no longer badges. */}
          <span>
            <span className={tabBarStyles.tabLabel} style={{ fontWeight: inviteCount && inviteCount > 0 ? 700 : undefined }}>News</span>{inviteCount && inviteCount > 0 ? (
              <span style={{ marginLeft: 4, fontSize: 12, fontWeight: 700 }}>({inviteCount})</span>
            ) : null}
          </span>
        </button>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'connections' ? tabBarStyles.tabBtnActive : ''}`}
          aria-current={activeTab === 'connections' ? 'page' : undefined}
          aria-label="Connections"
          onClick={() => setActiveTab('connections')}
        >
          <svg className={tabBarStyles.tabIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
          </svg>
          <span className={tabBarStyles.tabLabel}>Connections</span>
        </button>

        <div className={tabBarStyles.syncActions}>
          {showCheck && (
            <>
              <span className={`${tabBarStyles.syncLabel} ${tabBarStyles.fadeOut}`} style={{ color: '#22c55e' }}>Synced</span>
              <div className={`${tabBarStyles.syncIcon} ${tabBarStyles.fadeOut}`}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
            </>
          )}
          {(activeTab === 'schedule' || activeTab === 'gymbyst') && scheduleView && onScheduleViewToggle && (
            <button
              className={`${tabBarStyles.themeToggleBtn} ${tabBarStyles.viewToggleBtn}`}
              onClick={onScheduleViewToggle}
              aria-label={scheduleViewLabel(scheduleView)}
              title={scheduleViewLabel(scheduleView)}
            >
              <ScheduleViewIcon view={scheduleView} />
            </button>
          )}
          <button
            className={tabBarStyles.themeToggleBtn}
            onClick={handleThemeToggle}
            aria-label={themeModeLabel(themeMode)}
            title={themeModeLabel(themeMode)}
          >
            <ThemeIcon mode={themeMode} />
          </button>
        </div>
      </div>
    </div>
  )
}

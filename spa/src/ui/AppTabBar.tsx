import tabBarStyles from '../styles/tabs.module.css'
import type { ArboxLesson } from '../api/arbox'

export type AppTab = 'schedule' | 'bookings' | 'connections' | 'news'

interface AppTabBarProps {
  activeTab: AppTab
  setActiveTab: (tab: AppTab) => void
  userClassesLoaded: boolean
  boxesId: number | null
  fetchUserClasses: (id: number) => Promise<ArboxLesson[]>
  syncCompleteAt?: number | null
  newsUnreadCount?: number
  inviteCount?: number
}

export function AppTabBar({ 
  activeTab, 
  setActiveTab, 
  userClassesLoaded, 
  boxesId, 
  fetchUserClasses,
  syncCompleteAt,
  newsUnreadCount,
  inviteCount
}: AppTabBarProps) {
  const showCheck = syncCompleteAt && (Date.now() - syncCompleteAt < 5000)

  return (
    <div className={tabBarStyles.tabBar}>
      <div className={tabBarStyles.tabBarInner}>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'schedule' ? tabBarStyles.tabBtnActive : ''}`}
          aria-current={activeTab === 'schedule' ? 'page' : undefined}
          onClick={() => setActiveTab('schedule')}
        >
          Schedule
        </button>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'bookings' ? tabBarStyles.tabBtnActive : ''}`}
          aria-current={activeTab === 'bookings' ? 'page' : undefined}
          onClick={() => {
            setActiveTab('bookings')
            if (!userClassesLoaded && boxesId) {
              fetchUserClasses(boxesId)
            }
          }}
        >
          Bookings
        </button>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'connections' ? tabBarStyles.tabBtnActive : ''}`}
          aria-current={activeTab === 'connections' ? 'page' : undefined}
          onClick={() => setActiveTab('connections')}
        >
          Connections
        </button>
        <button
          className={`${tabBarStyles.tabBtn} ${activeTab === 'news' ? tabBarStyles.tabBtnActive : ''} ${newsUnreadCount ? tabBarStyles.tabBtnHasUnread : ''}`}
          aria-current={activeTab === 'news' ? 'page' : undefined}
          onClick={() => setActiveTab('news')}
        >
          <span style={{ fontWeight: inviteCount && inviteCount > 0 ? 700 : undefined }}>News</span>{inviteCount && inviteCount > 0 ? (
            <span style={{ marginLeft: 4, fontSize: 12, fontWeight: 700 }}>({inviteCount})</span>
          ) : null}{newsUnreadCount && newsUnreadCount > 0 ? (
            <span style={{ marginLeft: 4, fontSize: 11 }}>{newsUnreadCount}</span>
          ) : null}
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
        </div>
      </div>
    </div>
  )
}

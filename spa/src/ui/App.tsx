import layoutStyles from '../styles/layout.module.css'
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { MenuBar } from './MenuBar'
import { LoginPage } from './LoginPage'
import { WeeklySchedulePage } from './WeeklySchedulePage'
import { BookingsPage } from './BookingsPage'
import { GymbystPage } from './GymbystPage'
import { ConnectionsPage } from './ConnectionsPage'
import { NewsPage } from './NewsPage'
import { useAuth } from '../hooks/useAuth'
import { useFeed } from '../hooks/useFeed'
import { friendRequestDisplayName } from '../api/feed'
import { useBookings } from '../hooks/useBookings'
import { useSync } from '../hooks/useSync'
import { useInvitations } from '../hooks/useInvitations'
import { LoadingOverlay } from './LoadingOverlay'
import { AppTabBar, type AppTab } from './AppTabBar'
import type { ArboxLesson, ArboxFeedFriendRequest, ArboxTranslationsResponse } from '../api/arbox'
import { type MembershipUsageCopy } from '../lib/membershipUsage'
import { useAppError, ErrorProvider, createErrorHandler } from './AppErrorDisplay'
import { useToast } from './Toasts'
import { Footer } from './Footer'
import { setupAlarm, deleteAlarm } from '../hooks/useAlarms'
import { detectPlatform, alarmBlockerFor } from '../lib/platform'
import { loadScheduleView, saveScheduleView, type ScheduleView } from '../lib/scheduleView'
import { InstallDialog } from './InstallDialog'
import { NotifyPermissionDialog } from './NotifyPermissionDialog'
import { deleteAutoSignupLesson, getAlarmUuid, deleteAlarmUuid, saveAlarmUuid, saveAutoSignupLesson, getAutoSignupAttempts, getAutoSignupLessons, getDb, type AutoSignupEntry, type AutoSignupAttempt } from '../services/syncStorage'
import { AutoSignupResultModal } from './AutoSignupResultModal'
import { getFilterLocationId, saveFilterLocationId } from './storage'

function useInstallPrompt() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  const platform = useMemo(() => detectPlatform(), [])

  useEffect(() => {
    const handler = (e: BeforeInstallPromptEvent) => {
      e.preventDefault()
      setPrompt(e)
    }
    // Chromium fires beforeinstallprompt once the site is installable; we keep
    // the event and offer our own button. Other browsers never fire it — the
    // install dialog explains their manual path instead.
    window.addEventListener('beforeinstallprompt', handler as EventListener)
    const onInstalled = () => {
      setInstalled(true)
      setPrompt(null)
    }
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handler as EventListener)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  function install() {
    if (!prompt) return
    prompt.prompt().catch(() => {})
    // Mark installed as soon as the user accepts: appinstalled can lag behind
    // (or not fire at all in some edge cases), and AppInner reacts to this
    // flag by closing the dialog and showing the success toast.
    prompt.userChoice.then((choice) => {
      setPrompt(null)
      if (choice.outcome === 'accepted') setInstalled(true)
    }).finally(() => setPrompt(null))
  }

  // Platforms with an install path: iOS (share-sheet instructions — the only
  // way lesson alarms can work there at all), Chromium (native prompt or menu),
  // Firefox Android (manual add). Desktop Safari/Firefox receive push in the
  // tab without installing, so there's no entry point for them.
  const canOfferInstall =
    !platform.isStandalone && !installed &&
    (platform.isIOS || platform.isChromium || platform.isFirefoxAndroid)

  return { prompt, installed, install, platform, canOfferInstall }
}


export function App() {
  return (
    <ErrorProvider>
      <div className={layoutStyles.app}>
        <AppInner />
      </div>
    </ErrorProvider>
  )
}

function AppInner() {
  const { showError } = useAppError()
  const { showToast } = useToast()
  const errorHandler = createErrorHandler(showError)
  const auth = useAuth()
  const {
    client, profile, startupError, booting, retrying, loadingProgress, loadingStepLabel,
    memberships, membershipsError,
    selectedMembershipId, setSelectedMembershipId,
    locations, selectedLocationId, setSelectedLocationId,
    boxesId, refreshShellData, onLogout,
  } = auth

  const [activeTab, setActiveTab] = useState<AppTab>('schedule')
  // Week grid vs. single-day picker layout — a persisted user choice (the
  // tab-bar toggle), not viewport-driven; phones always use the day layout.
  const [scheduleView, setScheduleView] = useState<ScheduleView>(() => loadScheduleView())
  const handleScheduleViewToggle = () => {
    const next: ScheduleView = scheduleView === 'week' ? 'day' : 'week'
    setScheduleView(next)
    saveScheduleView(next)
  }
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [syncCompleteAt, setSyncCompleteAt] = useState<number | null>(null)
  const [scheduleKey, setScheduleKey] = useState(0)
  const [autoSignupLessons, setAutoSignupLessons] = useState<Map<number, AutoSignupEntry>>(new Map())
  const [installDialogOpen, setInstallDialogOpen] = useState(false)
  // Lesson whose alarm is waiting on the notify-permission explainer dialog.
  const [alarmAskLesson, setAlarmAskLesson] = useState<ArboxLesson | null>(null)
  const [pendingAutoSignupAttempts, setPendingAutoSignupAttempts] = useState<AutoSignupAttempt[]>([])
  const [availableLocations, setAvailableLocations] = useState<[number, string][]>([])
  const [filterLocationId, setFilterLocationId] = useState<number | null>(() => getFilterLocationId())
  const autoSelectedRef = useRef(false)

  const handleFilterLocationChange = useCallback((id: number) => {
    saveFilterLocationId(id === 0 ? null : id)
    setFilterLocationId(id === 0 ? null : id)
    setScheduleKey(k => k + 1)
  }, [])

  const handleLessonsReady = useCallback((lessons: ArboxLesson[]) => {
    if (autoSelectedRef.current) return
    autoSelectedRef.current = true

    const saved = getFilterLocationId()
    if (saved) {
      const valid = lessons.some(l => l.locations_box?.id === saved)
      if (valid) return
    }

    const counts = new Map<number, number>()
    for (const l of lessons) {
      if (l.locations_box?.id) {
        counts.set(l.locations_box.id, (counts.get(l.locations_box.id) || 0) + 1)
      }
    }
    if (counts.size > 0) {
      let bestId = 0, bestCount = 0
      for (const [id, count] of counts) {
        if (count > bestCount) {
          bestCount = count
          bestId = id
        }
      }
      if (bestId > 0) {
        saveFilterLocationId(bestId)
        setFilterLocationId(bestId)
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const lessons = await getAutoSignupLessons()
      if (!cancelled) {
        setAutoSignupLessons(new Map(lessons.map(l => [l.lesson.id, l])))
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const attempts = await getAutoSignupAttempts()
      if (!cancelled) {
        setPendingAutoSignupAttempts(attempts)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  // Listen for service worker push via BroadcastChannel (auto-signup results)
  useEffect(() => {
    const channel = new BroadcastChannel('arbox-sync')
    const handler = async (e: MessageEvent) => {
      const data = e.data as { type?: string; lesson_id?: number } | undefined
      if (data?.type === 'auto-signup-result' && data.lesson_id) {
        setAutoSignupLessons(prev => {
          const next = new Map(prev)
          if (prev.has(data.lesson_id!)) {
            next.delete(data.lesson_id!)
          }
          return next
        })
        setScheduleKey(prev => prev + 1)
        if (boxesIdRef.current) {
          fetchUserClassesRef.current(boxesIdRef.current).catch(() => {})
        }
        const attempts = await getAutoSignupAttempts()
        setPendingAutoSignupAttempts(attempts)
      }
    }
    channel.addEventListener('message', handler)
    return () => { channel.removeEventListener('message', handler); channel.close() }
  }, [])

  async function dismissAutoSignupResults() {
    if (pendingAutoSignupAttempts.length === 0) return
    
    const idsToRemove = pendingAutoSignupAttempts.map(a => a.id)
    
    setPendingAutoSignupAttempts([])
    
    try {
      const db = await getDb()
      return new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('autoSignupAttempts', 'readwrite')
        const store = transaction.objectStore('autoSignupAttempts')
        for (const id of idsToRemove) {
          store.delete(id)
        }
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
      })
    } catch (e) {
      console.warn('[App] Failed to dismiss auto-signup results:', e)
    }
  }

  async function handleAutoSignupToggle(lesson: ArboxLesson) {
    if (autoSignupLessons.has(lesson.id)) {
      const alarmUuid = getAlarmUuid(lesson.id)
      if (alarmUuid) {
        deleteAlarm(alarmUuid).catch(() => {})
        deleteAlarmUuid(lesson.id)
      }
      await deleteAutoSignupLesson(lesson.id)
      setAutoSignupLessons(prev => {
        const next = new Map(prev)
        next.delete(lesson.id)
        return next
      })
    } else {
      // Platform gate: iOS only delivers web push from an installed home-screen
      // web app (16.4+), and in-app webviews / ancient browsers may lack
      // PushManager entirely. Guide the user instead of failing silently.
      const registration = typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? (window.__swRegistration ?? await navigator.serviceWorker.getRegistration())
        : undefined
      const blocker = alarmBlockerFor(install.platform, !!registration?.pushManager)
      if (blocker) {
        if (blocker === 'ios-not-installed') {
          setInstallDialogOpen(true)
        } else if (blocker === 'ios-old-version') {
          showToast('error', 'Lesson alarms need iOS 16.4 or newer.', 'Update iOS to enable them.')
        } else if (install.platform.isInAppBrowser) {
          showToast('error', 'Open Suparbox in Safari to use lesson alarms.')
        } else {
          showToast('error', 'This browser can’t run lesson alarms.', 'Try Chrome, Edge, or Firefox instead.')
        }
        return
      }

      // First click on a lesson: fire the browser's native prompt and show
      // the explainer together; the dialog dismisses as soon as the user
      // answers the prompt.
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        setAlarmAskLesson(lesson)
        const permission = await Notification.requestPermission()
        setAlarmAskLesson(null)
        if (permission !== 'granted') {
          showToast('error', 'Notifications are blocked.', 'Allow notifications for this site in your browser settings, then try again.')
          return
        }
      }
      await finishAutoSignup(lesson)
    }
  }

  /** Permission gate + push subscription + alarm registration. Runs directly
   *  when permission is already decided, or after the explainer dialog. */
  async function finishAutoSignup(lesson: ArboxLesson) {
    const registration = typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? (window.__swRegistration ?? await navigator.serviceWorker.getRegistration())
      : undefined
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        showToast('error', 'Notifications are blocked.', 'Allow notifications for this site in your browser settings, then try again.')
        return
      }
    }

    try {
      const subscription = await registration!.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: import.meta.env.VITE_VAPID_PUBLIC_KEY || null
      });
      console.log("subscription: ", subscription)

      if (profile?.id && selectedMembershipId) {
        const result = await setupAlarm(lesson, selectedMembershipId, subscription as any).catch(() => ({ success: false } as const))
        if (!result.success || !result.uuid) {
          const entry: AutoSignupEntry = { lesson, membership_id: selectedMembershipId, alarm_time: '' }
          setAutoSignupLessons(prev => new Map([...prev, [lesson.id, entry]]))
          await saveAutoSignupLesson(entry)
        } else {
          saveAlarmUuid(lesson.id, result.uuid)
          const entry: AutoSignupEntry = { lesson, membership_id: selectedMembershipId, alarm_time: result.alarm_time! }
          setAutoSignupLessons(prev => new Map([...prev, [lesson.id, entry]]))
          await saveAutoSignupLesson(entry)
        }
      }
    } catch (err) {
      console.error('[App] failed to set up alarm:', err)
      showToast('error', 'Couldn’t turn on the alarm.', err instanceof Error ? err.message : undefined)
    }
  }

  const autoSignupIds = useMemo(() => new Set(autoSignupLessons.keys()), [autoSignupLessons])

  // Initialize domain-specific hooks
  const feed = useFeed(profile ? client : null, { onError: showError, currentUserId: profile?.id })
  const bookings = useBookings(profile ? client : null)
  const sync = useSync()
  const invitations = useInvitations(profile ? client : null, selectedMembershipId, showError)

  // The monthly-lesson wording comes from the server's translation
  // strings, exactly like the official app (HAR: GET /api/v2/translations/
  // <lang>). The bubble falls back to built-in strings when unavailable.
  const [membershipCopy, setMembershipCopy] = useState<MembershipUsageCopy>(null)
  const profileLanguage = profile?.language
  useEffect(() => {
    // Wait for the restored session: `client` exists before the tokens are
    // in memory, and calling earlier would 401 (the endpoint is public on
    // the real API, but the mock — like most endpoints — checks the token).
    if (!client || !profileLanguage) return
    let alive = true
    client
      .translations(profileLanguage)
      .then((res: ArboxTranslationsResponse) => {
        if (!alive) return
        const d = res.default ?? {}
        setMembershipCopy({
          bookingsLeft: d.screensMembershipCardBookingsLeft ?? null,
          bookingsLeftOnly: d.screensMembershipCardBookingsLeftOnly ?? null,
        })
      })
      .catch(() => { /* keep the fallback copy */ })
    return () => { alive = false }
  }, [client, profileLanguage])

  useEffect(() => {
    if (feed.scheduleInvitations.length > 0) {
      invitations.setScheduleInvitations(feed.scheduleInvitations)
    }
  }, [feed.scheduleInvitations])

  // Friend request actions (News tab). useFeed performs the reference-app
  // sequence (approve → delete card); on success refresh the shell data — the
  // reference app refetches the profile right after approving — so the new
  // friend shows up in avatar highlighting immediately, plus a confirmation
  // toast.
  const handleAcceptFriendRequest = useCallback(async (req: ArboxFeedFriendRequest) => {
    const ok = await feed.onAcceptFriendRequest?.(req)
    if (ok) {
      showToast('success', `You're now friends with ${friendRequestDisplayName(req)}`)
      refreshShellData().catch(() => { /* friends list refreshes on next launch */ })
    }
  }, [feed, showToast, refreshShellData])

  // When the feed brings genuinely new content — unseen club news or a friend
  // request we haven't surfaced yet — open the app directly on the News tab.
  // One-shot per session: if the user switches away afterwards, don't yank
  // them back. useFeed marks the items notified once they're surfaced, so
  // this fires only on the launch where the content is actually new.
  const newsAutoOpenedRef = useRef(false)
  useEffect(() => {
    if (newsAutoOpenedRef.current) return
    if (feed.freshNewsIds.length > 0 || feed.freshInviteIds.length > 0 || (feed.freshFriendRequestIds?.length ?? 0) > 0) {
      newsAutoOpenedRef.current = true
      setActiveTab('news')
    }
  }, [feed.freshNewsIds, feed.freshInviteIds, feed.freshFriendRequestIds])

  // Refs to avoid stale closures
  const boxesIdRef = useRef(boxesId)
  useEffect(() => { boxesIdRef.current = boxesId }, [boxesId])
  const fetchUserClassesRef = useRef(bookings.fetchUserClasses)
  useEffect(() => { fetchUserClassesRef.current = bookings.fetchUserClasses }, [])

  // Surface OAuth/sync errors from the sync hook as toasts (once per distinct
  // message). Clicking the toast jumps to the Connections tab, where the error
  // alert with Reconnect/Dismiss lives.
  const oauthShownRef = useRef<string | null>(null)

  useEffect(() => {
    if (sync.oauthError && oauthShownRef.current !== sync.oauthError) {
      showError(sync.oauthError, 'Google Calendar', () => setActiveTab('connections'))
      oauthShownRef.current = sync.oauthError
    }
  }, [sync.oauthError, showError])

  // Surface a successful Google connection as a toast (only once), same
  // one-shot pattern as the OAuth errors above.
  const oauthSuccessShownRef = useRef(false)
  useEffect(() => {
    if (sync.oauthSuccess && !oauthSuccessShownRef.current) {
      showToast('success', sync.oauthSuccess)
      // Bring the user to the Connections tab: syncJustConnected expands the
      // Google Calendar card there, so the Connected state and controls are
      // immediately visible after the OAuth round-trip.
      setActiveTab('connections')
      oauthSuccessShownRef.current = true
    }
  }, [sync.oauthSuccess, showToast])

  // Surface startup errors into the global error display
  useEffect(() => {
    if (startupError) showError(startupError)
  }, [startupError, showError])

  // Preload bookings on startup if auto-sync is enabled
  useEffect(() => {
    if (sync.syncOnLaunch && boxesId && !bookings.userClassesLoaded) {
      bookings.fetchUserClasses(boxesId)
    }
  }, [sync.syncOnLaunch, boxesId, bookings.userClassesLoaded])

  // Auto-sync after bookings are loaded
  useEffect(() => {
    if (!sync.syncOnLaunch || !sync.googleToken || !sync.arboxCalendarId) return
    if (!bookings.userClassesLoaded || !bookings.userClasses.length) return

    console.log('[auto-sync] running, lessons:', bookings.userClasses.length, 'onLaunch:', sync.syncOnLaunch, 'token:', !!sync.googleToken, 'calId:', sync.arboxCalendarId)

    const timer = setTimeout(async () => {
      try {
        console.log('[auto-sync] about to sync, lessons:', bookings.userClasses.map(l => ({ id: l.id, date: l.date, time: l.time, past: l.past })))
        const result = await sync.syncNow(bookings.userClasses)
        console.log('[auto-sync] synced:', [...result.syncedIds], 'newly created:', [...result.createdIds])
        if (result.syncedIds.size) {
          bookings.setSyncedLessonIds(prev => new Set([...prev, ...result.syncedIds]))
        }

        // Unsync lessons that are no longer in active bookings
        const currentLessonIds = new Set(bookings.userClasses.map(l => l.id))
        for (const syncedId of bookings.syncedLessonIds) {
          if (!currentLessonIds.has(syncedId)) {
            try {
              await sync.unsyncLesson(syncedId)
              bookings.setSyncedLessonIds(prev => {
                const next = new Set(prev)
                next.delete(syncedId)
                return next
              })
            } catch (e: any) {
              console.warn(`[auto-sync] Failed to unsync lesson ${syncedId}:`, e)
            }
          }
        }

        // Only celebrate lessons that actually got a NEW Google event this run —
        // already-mapped lessons make no network call and must not re-toast.
        const createdCount = result.createdIds.size
        if (createdCount > 0) {
          showToast('success', `Auto-synced ${createdCount} lesson${createdCount === 1 ? '' : 's'} to Google Calendar`)
        }
        setSyncCompleteAt(Date.now())
      } catch (e: any) {
        console.error('Auto-sync failed:', e)
        showError(e?.message || 'Auto-sync failed. Some lessons could not be synced to Google Calendar.', 'Google Calendar')
      }
    }, 500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync.syncOnLaunch, sync.googleToken, sync.arboxCalendarId, bookings.userClassesLoaded, bookings.userClasses.length])

  // Clear sync complete indicator after 5 seconds
  useEffect(() => {
    if (!syncCompleteAt) return
    const timer = setTimeout(() => setSyncCompleteAt(null), 5000)
    return () => clearTimeout(timer)
  }, [syncCompleteAt])

  function onScheduleDataReady() {
    setScheduleLoading(false)
  }

  async function handleConnectGoogle() {
    try {
      await sync.connectGoogle()
    } catch (e: any) {
      showError(e.message || 'Failed to connect Google Calendar', 'Google Calendar')
    }
  }

  /** Toast shown when the user triggers a calendar action without a connection.
   *  Clicking it (or its button) opens the Connections tab in settings. */
  function showConnectFirstToast(what: string) {
    showToast(
      'error',
      `Connect to Google Calendar first to ${what}.`,
      'Google Calendar not connected',
      () => setActiveTab('connections'),
    )
  }

  async function handleSyncLesson(lesson: any) {
    if (!sync.googleToken) {
      showConnectFirstToast('sync your lessons')
      return
    }
    try {
      const synced = await sync.syncLesson(lesson)
      if (synced?.size) {
        bookings.setSyncedLessonIds(prev => new Set([...prev, ...synced]))
      }
      const name = lesson?.box_categories?.name
      showToast('success', name ? `Synced "${name}" to Google Calendar` : 'Synced to Google Calendar')
    } catch (e: any) {
      console.error('Lesson sync failed:', e)
      const name = lesson?.box_categories?.name
      showError(e.message || 'Failed to sync lesson', name ? `Sync "${name}"` : 'Google Calendar')
    }
  }

  async function handleUnsyncLesson(lesson: any) {
    if (!sync.googleToken) {
      showConnectFirstToast('manage your calendar syncs')
      return
    }
    try {
      await sync.unsyncLesson(lesson.id)
      bookings.setSyncedLessonIds(prev => {
        const next = new Set(prev)
        next.delete(lesson.id)
        return next
      })
      const name = lesson?.box_categories?.name
      showToast('success', name ? `Removed "${name}" from Google Calendar` : 'Removed from Google Calendar')
    } catch (e: any) {
      console.error('Unsync failed:', e)
      const name = lesson?.box_categories?.name
      showError(e?.message || 'Failed to unsync lesson', name ? `Unsync "${name}"` : 'Google Calendar')
    }
  }

  async function handleActionOnLesson(_lesson: any) {
    if (boxesId) {
      await bookings.fetchUserClasses(boxesId)
    }
    setScheduleKey(prev => prev + 1)
  }

  async function handleManualSync() {
    try {
      const result = await sync.syncNow(bookings.userClasses)
      if (result.syncedIds.size) {
        bookings.setSyncedLessonIds(prev => new Set([...prev, ...result.syncedIds]))
      }
      setSyncCompleteAt(Date.now())
    } catch (e: any) {
      console.error('Sync failed:', e)
      showError(e.message || 'Manual sync failed', 'Google Calendar')
    }
  }

  async function handleDisconnectGoogle() {
    try {
      await sync.disconnectGoogle()
      showToast('success', 'Google Calendar disconnected')
    } catch (e: any) {
      showError(e.message || 'Failed to disconnect Google Calendar', 'Google Calendar')
    }
  }

  // Permanent dismissal of a failed/expired Google session: clears the stored
  // credentials so the error cannot recur on the next page load.
  async function handleDismissSyncError() {
    try {
      await sync.dismissSyncError()
    } catch (e: any) {
      showError(e.message || 'Failed to clear Google Calendar session', 'Google Calendar')
    }
  }

  const handleScheduleError = useCallback((msg: string, ctx?: string) => {
    showError(msg, ctx)
  }, [showError])

  // Success feedback for schedule actions — one fixed-position toast for all of them.
  const handleScheduleFeedback = useCallback((kind: 'subscribed' | 'unsubscribed' | 'standby-joined' | 'standby-left', l: ArboxLesson) => {
    const name = l.box_categories?.name ?? 'class'
    const time = typeof l.time === 'string' && l.time ? ` at ${l.time.slice(0, 5)}` : ''
    const message =
      kind === 'subscribed' ? `Joined ${name}${time}` :
      kind === 'unsubscribed' ? `Left ${name}${time}` :
      kind === 'standby-joined' ? `Joined the waitlist for ${name}${time}` :
      `Left the waitlist for ${name}${time}`
    showToast('success', message)
  }, [showToast])

  const handleInviteFriend = useCallback(async (lesson: ArboxLesson, friendUserId: number) => {
    try {
      await client.inviteFriend({ schedule_id: lesson.id, friend_users_id: friendUserId })
      showToast('success', `Invitation sent for ${lesson.box_categories?.name ?? 'class'}`)
    } catch (e) {
      errorHandler.handleApiError(e, `Invite "${lesson.box_categories?.name ?? 'class'}"`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, showToast])

  const install = useInstallPrompt()

  // Install succeeded (prompt accepted, or appinstalled fired): the dialog has
  // done its job — close it and confirm with a toast, consistent with every
  // other action in the app.
  useEffect(() => {
    if (!install.installed) return
    setInstallDialogOpen(false)
    showToast('success', 'Suparbox installed!', 'Launch it from your desktop or app list.')
  }, [install.installed, showToast])

  const installFooterProps = { canOfferInstall: install.canOfferInstall, onOpenDialog: () => setInstallDialogOpen(true) }
  const installDialog = (
    <>
      <InstallDialog
        open={installDialogOpen}
        onClose={() => setInstallDialogOpen(false)}
        promptAvailable={!!install.prompt}
        onInstall={install.install}
        platform={install.platform}
      />
      <NotifyPermissionDialog
        open={!!alarmAskLesson}
        onClose={() => setAlarmAskLesson(null)}
      />
    </>
  )

  if (booting || retrying) {
    return (<div className={layoutStyles.app}><LoadingOverlay message={startupError ?? undefined} progress={loadingProgress} label={loadingStepLabel} /></div>)
  }

  if (!profile) {
    return (
      <div className={layoutStyles.app} style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <>
          <LoginPage
            onLogin={async (input) => {
              await client.login(input)
              await refreshShellData()
            }}
            onMfaRequest={(input) => client.requestMfaCode(input)}
            onMfaLogin={async (input) => {
              await client.loginMfa(input)
              await refreshShellData()
            }}
            install={installFooterProps}
          />
          {installDialog}
        </>
      </div>
    )
  }

  return (
    <div className={layoutStyles.app}>
      <>
      {scheduleLoading && activeTab === 'schedule' ? (
        <LoadingOverlay progress={100} label="Loading weekly schedule..." />
      ) : null}
          <MenuBar 
            profile={profile} 
            onLogout={onLogout}
            memberships={memberships}
            selectedMembershipId={selectedMembershipId}
            onMembershipChange={setSelectedMembershipId}
            locations={locations}
            selectedLocationId={selectedLocationId}
            onLocationChange={setSelectedLocationId}
            filterLocations={availableLocations}
            selectedFilterLocationId={filterLocationId}
            onFilterLocationChange={handleFilterLocationChange}
            activeTab={activeTab}
            feedMemberships={feed.feedMemberships}
            membershipCopy={membershipCopy}
          />

          <AppTabBar 
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            userClassesLoaded={bookings.userClassesLoaded}
            boxesId={boxesId}
            fetchUserClasses={async (id) => bookings.fetchUserClasses(id)}
            syncCompleteAt={syncCompleteAt}
            inviteCount={invitations.scheduleInvitations.length || undefined}
            scheduleView={scheduleView}
            onScheduleViewToggle={handleScheduleViewToggle}
          />

          <div className={activeTab === 'schedule' ? '' : layoutStyles.hiddenTab}>
            <WeeklySchedulePage
              client={client}
              boxesId={boxesId}
              memberships={memberships}
              membershipsError={membershipsError}
              selectedMembershipId={selectedMembershipId}
              onMembershipChange={setSelectedMembershipId}
              onError={handleScheduleError}
              onFeedback={handleScheduleFeedback}
              onLeaveLesson={bookings.unsubscribeFromLesson}
              friends={profile?.friend_connection ?? undefined}
              currentUserId={profile?.id}
              onInviteFriend={handleInviteFriend}
              onDataReady={onScheduleDataReady}
              onLessonsReady={handleLessonsReady}
              onAction={handleActionOnLesson}
              scheduleKey={scheduleKey}
              autoSignupSet={autoSignupIds}
              onAutoSignupToggle={handleAutoSignupToggle}
              selectedLocationId={selectedLocationId}
              filterLocationId={filterLocationId}
              onAvailableLocations={(locs) => setAvailableLocations(locs)}
              dayView={scheduleView === 'day'}
            />
          </div>

          <div className={activeTab === 'bookings' ? '' : layoutStyles.hiddenTab}>
            <BookingsPage
              lessons={bookings.userClasses}
              onUnsubscribe={(l) => {
                if (typeof l.user_booked !== 'number') return
                const name = l.box_categories?.name ?? 'class'
                bookings.setBookingBusy(prev => ({ ...prev, [l.id]: true }))
                bookings.unsubscribeFromLesson(l)
                  .then(() => showToast('success', `Left ${name}`))
                  .catch(e => errorHandler.handleApiError(e, `Leave "${name}"`))
                  .finally(() => {
                    bookings.setBookingBusy(prev => ({ ...prev, [l.id]: false }))
                    handleActionOnLesson(l)
                  })
              }}
              onSyncBooking={handleSyncLesson}
              onUnsyncBooking={handleUnsyncLesson}
              syncedLessonIds={bookings.syncedLessonIds}
              actionBusy={bookings.bookingBusy}
              onRefresh={() => boxesId && bookings.fetchUserClasses(boxesId)}
              googleConnected={!!sync.googleToken}
              friends={profile?.friend_connection ?? undefined}
              currentUserId={profile?.id}
              onInviteFriend={handleInviteFriend}
              autoSignupLessons={Array.from(autoSignupLessons.values())}
              onRemoveAutoSignup={(id) => { const l = autoSignupLessons.get(id); if (l) handleAutoSignupToggle(l.lesson) }}
            />
          </div>

          <div className={activeTab === 'gymbyst' ? '' : layoutStyles.hiddenTab}>
            <GymbystPage dayView={scheduleView === 'day'} />
          </div>

          <div className={activeTab === 'news' ? '' : layoutStyles.hiddenTab}>
            <NewsPage 
              messages={feed.feedMessages}
              invitations={invitations.scheduleInvitations}
              dismissedNewsIds={feed.dismissedNewsIds}
              freshNewsIds={feed.freshNewsIds}
              freshInviteIds={feed.freshInviteIds}
              onDismissNews={feed.onDismissNews}
              onAcceptInvite={invitations.onAcceptInvite}
              onJoinStandbyInvite={invitations.onJoinStandbyInvite}
              onDismissInvite={invitations.onDismissInvite}
              inviteBusy={invitations.inviteBusy}
              friends={profile?.friend_connection ?? undefined}
              currentUserId={profile?.id}
              friendRequests={feed.friendRequests ?? []}
              friendRequestBusy={feed.friendRequestBusy}
              freshFriendRequestIds={feed.freshFriendRequestIds ?? []}
              onAcceptFriendRequest={handleAcceptFriendRequest}
              onDismissFriendRequest={feed.onDismissFriendRequest}
            />
          </div>

          <div className={activeTab === 'connections' ? '' : layoutStyles.hiddenTab}>
            <ConnectionsPage
              googleConnected={!!sync.googleToken}
              googleConfigured={sync.googleConfigured}
              onConnectGoogle={handleConnectGoogle}
              onManualSync={handleManualSync}
              onCancelSync={handleDisconnectGoogle}
              syncStatus={sync.syncStatus}
              syncBusy={sync.syncBusy}
              syncCompleteAt={syncCompleteAt}
              syncOnLaunch={sync.syncOnLaunch}
              onToggleSyncOnLaunch={sync.toggleSyncOnLaunch}
              syncJustConnected={!!sync.oauthSuccess}
              onDismissSyncError={handleDismissSyncError}
            />
          </div>

          <Footer install={installFooterProps} />
          {installDialog}

          {pendingAutoSignupAttempts.length > 0 && (
            <AutoSignupResultModal attempts={pendingAutoSignupAttempts} onClose={dismissAutoSignupResults} />
          )}
        </>
    </div>
  )
}

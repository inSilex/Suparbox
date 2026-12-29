import { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import type { ArboxLesson, ArboxBetweenDatesResponse, ArboxApiError, ArboxMembership, ArboxFriendConnection } from '../api/arbox'
import { toISODateLocalKey, weekRangeIso, startOfWeekLocal, addDaysLocal, formatMonthDay, formatDayShort, formatTime, formatLessonDateTime } from './WeekUtils'
import { ConfirmDialog } from './ConfirmDialog'
import { LessonAttendeesDialog } from './LessonAttendeesDialog'
import { coachFullName, boxLabel, bookingsLabel, waitlistLabel, isLessonPast, isRegistrationEnabled } from './lessonUtils'
import { FriendInviteModal } from './FriendInviteModal'
import { createErrorHandler } from './AppErrorDisplay'
import layoutStyles from '../styles/layout.module.css'
import weeklyScheduleStyles from '../styles/weekly_schedule.module.css'
import componentStyles from '../styles/components.module.css'
import { LessonCard, LessonActions, LessonInfoSection } from './LessonCard'

const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function WeeklySchedulePage(props: {
  client: any
  boxesId: number | null
  memberships: ArboxMembership[]
  membershipsError: string | null
  selectedMembershipId: number | null
  onMembershipChange: (id: number) => void
  onError?: (msg: string, ctx?: string) => void
  onFeedback?: (kind: 'subscribed' | 'unsubscribed' | 'standby-joined' | 'standby-left', lesson: ArboxLesson) => void
  /** Single leave implementation, wired by App to useBookings.unsubscribeFromLesson (shared with the bookings view). */
  onLeaveLesson: (lesson: ArboxLesson) => Promise<void>
  onSubscribe?: (lesson: ArboxLesson) => void
  friends?: ArboxFriendConnection[]
  currentUserId?: number
  onInviteFriend?: (lesson: ArboxLesson, friendUserId: number) => void
  onDataReady?: () => void
  onLessonsReady?: (lessons: ArboxLesson[]) => void
  onAction?: (lesson: ArboxLesson) => void
  scheduleKey?: number
  autoSignupSet?: Set<number>
  onAutoSignupToggle?: (lesson: ArboxLesson) => void
  selectedLocationId?: number | null
  filterLocationId?: number | null
  onAvailableLocations?: (locations: [number, string][]) => void
  /** Manual single-day mode (tab-bar toggle): swaps the week grid for the
   *  mobile day-picker layout on any viewport width. */
  dayView?: boolean
}) {
  const {
    client, boxesId, scheduleKey, onInviteFriend,
    onSubscribe, friends, currentUserId, onAction
  } = props

  const friendIds = useMemo(() => {
    if (!friends || !currentUserId) return new Set<number>()
    const ids = new Set<number>()
    for (const fc of friends) {
      if (fc.users_id === currentUserId && fc.friend_user?.is_user) ids.add(fc.friend_users_id)
      else if (fc.friend_users_id === currentUserId && fc.user?.is_user) ids.add(fc.users_id)
    }
    return ids
  }, [friends, currentUserId])

  const [weekAnchor, setWeekAnchor] = useState(() => new Date())
  const [loading, setLoading] = useState(false)
  const [lessons, setLessons] = useState<ArboxLesson[]>([])
  const [highlightedLessonIds, setHighlightedLessonIds] = useState<Set<number>>(new Set())
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => {
    const now = new Date()
    return toISODateLocalKey(now)
  })
  const [actionBusy, setActionBusy] = useState<Record<number, 'subbing' | 'unsubbing' | 'joining' | 'leaving' | null>>({})

  const showAppError = useCallback((msg: string, ctx?: string) => {
    props.onError?.(msg, ctx)
  }, [props.onError])
  const errorHandler = createErrorHandler(showAppError)
  const abortControllerRef = useRef<AbortController | null>(null)
  const initialLoadDoneRef = useRef(false)
  // Single shared invite modal state — survives re-renders
  const [inviteLesson, setInviteLesson] = useState<ArboxLesson | null>(null)
  const [attendeesLesson, setAttendeesLesson] = useState<ArboxLesson | null>(null)

  const availableLocations = useMemo(() => {
    const map = new Map<number, string>()
    for (const l of lessons) {
      if (l.locations_box?.id && l.locations_box?.location) {
        map.set(l.locations_box.id, l.locations_box.location)
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [lessons])

  useEffect(() => {
    props.onAvailableLocations?.(availableLocations)
  }, [availableLocations, props.onAvailableLocations])

  const weekDays = useMemo(() => {
    const start = startOfWeekLocal(weekAnchor)
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDaysLocal(start, i)
      const key = toISODateLocalKey(d)
      return { date: d, key }
    })
  }, [weekAnchor])

  useEffect(() => {
    const inWeek = weekDays.some((d) => d.key === selectedDayKey)
    if (!inWeek) setSelectedDayKey(weekDays[0]?.key ?? selectedDayKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekDays])

  // Swipe gesture for mobile day navigation
  const swipeRef = useRef<HTMLDivElement>(null)
  const swipeStart = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = swipeRef.current
    if (!el) return
    function onTouchStart(e: TouchEvent) {
      swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    function onTouchEnd(e: TouchEvent) {
      if (!swipeStart.current) return
      const dx = e.changedTouches[0].clientX - swipeStart.current.x
      const dy = e.changedTouches[0].clientY - swipeStart.current.y
      swipeStart.current = null
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        setSelectedDayKey((prev) => {
          const idx = weekDays.findIndex((d) => d.key === prev)
          if (dx < 0 && idx >= 0 && idx < 6) return weekDays[idx + 1].key
          if (dx > 0 && idx > 0) return weekDays[idx - 1].key
          return prev
        })
      }
    }
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchend', onTouchEnd)
    }
  }, [weekDays])

  const fetchWeek = useCallback((options?: { silent?: boolean; highlightId?: number }) => {
    // Fallback — never get stuck forever even if API fails or boxesId is null
    let readyTimer: ReturnType<typeof setTimeout> | null = null
    readyTimer = setTimeout(() => {
      console.log('WeeklySchedulePage: 5s fallback timeout fired')
      if (!initialLoadDoneRef.current) {
        initialLoadDoneRef.current = true
        props.onDataReady?.()
      }
    }, 5000)

    if (!boxesId) {
      console.log('WeeklySchedulePage: boxesId is null, skipping fetch')
      if (readyTimer) clearTimeout(readyTimer)
      return Promise.resolve()
    }
    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller
    if (!options?.silent) {
      setLoading(true)
      setLessons([])
    }

    const { from, to } = weekRangeIso(weekAnchor)
    return client
      .scheduleBetweenDates({ from, to, locations_box_id: null, boxes_id: boxesId })
      .then((res: ArboxBetweenDatesResponse) => {
        if (controller.signal.aborted) return
        const newLessons = Array.isArray(res?.data) ? res.data : []
        setLessons(newLessons)
        
        props.onLessonsReady?.(newLessons)
        
        // Notify parent on first successful data load
        if (!initialLoadDoneRef.current && boxesId) {
          initialLoadDoneRef.current = true
          console.log('WeeklySchedulePage: onDataReady fired, lessons:', newLessons.length)
          props.onDataReady?.()
        }

        if (options?.highlightId) {
          setHighlightedLessonIds((prev) => {
            const next = new Set(prev)
            next.add(options.highlightId!)
            return next
          })
          setTimeout(() => {
            setHighlightedLessonIds((prev) => {
              const next = new Set(prev)
              next.delete(options.highlightId!)
              return next
            })
          }, 2000)
        }
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        if (!initialLoadDoneRef.current && boxesId) {
          initialLoadDoneRef.current = true
          props.onDataReady?.()
        }
        if (readyTimer) clearTimeout(readyTimer)
        const err = e as Partial<ArboxApiError> & { message?: string }
        if (typeof err?.status === 'number' && typeof err?.url === 'string') {
          showAppError(`HTTP ${err.status} ${err.url}`, 'Load schedule')
        } else {
          showAppError(err?.message ?? String(e), 'Load schedule')
        }
      })
      .finally(() => {
        if (readyTimer) clearTimeout(readyTimer)
        if (!controller.signal.aborted) setLoading(false)
      })
  }, [client, boxesId, weekAnchor, showAppError])

  const fetchWeekRef = useRef(fetchWeek)
  useEffect(() => {
    fetchWeekRef.current = fetchWeek
  }, [fetchWeek])

  useEffect(() => {
    if (scheduleKey && scheduleKey > 0) {
      fetchWeek({ silent: true })
    }
  }, [scheduleKey])

  useEffect(() => {
    fetchWeek()
    return () => { abortControllerRef.current?.abort() }
  }, [fetchWeek])

  const lessonsByDay = useMemo(() => {
    const map: Record<string, ArboxLesson[]> = {}
    for (const l of lessons) {
      const isActive = !l.status || l.status === 'active'
      if (!isActive) continue

      const locFilter = props.filterLocationId ?? null
      if (locFilter !== null && locFilter !== undefined) {
        const lessonLocId = l.locations_box?.id ?? null
        if (lessonLocId !== locFilter) continue
      }

      const key = l.date
      if (!key) continue
      if (!map[key]) map[key] = []
      map[key].push(l)
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))
    }
    return map
  }, [lessons, props.filterLocationId])

  const selectedLessons = lessonsByDay[selectedDayKey] ?? []
  const weekStart = weekDays[0]?.date
  const weekEnd = weekDays[6]?.date
  const weekLabel = weekStart && weekEnd ? `${formatMonthDay(weekStart)} - ${formatMonthDay(weekEnd)}` : ''

  async function handleSubscribe(l: ArboxLesson) {
    if (!props.selectedMembershipId) return
    setActionBusy((b) => ({ ...b, [l.id]: 'subbing' }))
    try {
      await client.subscribeToLesson({ schedule_id: l.id, membership_user_id: props.selectedMembershipId })
      await fetchWeek({ silent: true, highlightId: l.id })
      onSubscribe?.(l)
      onAction?.(l)
      props.onFeedback?.('subscribed', l)
    } catch (e) {
      errorHandler.handleApiError(e, `Join "${l.box_categories?.name}"`)
    } finally {
      setActionBusy((b) => { const n = { ...b }; delete n[l.id]; return n })
    }
  }

  // Leaving goes through a confirmation dialog — it's destructive and can
  // run up against the studio's cancellation window.
  const [leaveTarget, setLeaveTarget] = useState<ArboxLesson | null>(null)
  // Leaving the waitlist gets the same confirmation as leaving a booking.
  const [leaveStandbyTarget, setLeaveStandbyTarget] = useState<ArboxLesson | null>(null)

  async function handleUnsubscribe(l: ArboxLesson) {
    if (typeof l.user_booked !== 'number') return
    setActionBusy((b) => ({ ...b, [l.id]: 'unsubbing' }))
    try {
      // Delegate to the shared leave path (App wires this to the bookings hook,
      // which also cleans up Google Calendar sync state — same as the Bookings view).
      await props.onLeaveLesson(l)
      await fetchWeek({ silent: true, highlightId: l.id })
      onAction?.(l)
      props.onFeedback?.('unsubscribed', l)
    } catch (e) {
      errorHandler.handleApiError(e, `Leave "${l.box_categories?.name}"`)
    } finally {
      setActionBusy((b) => { const n = { ...b }; delete n[l.id]; return n })
    }
  }

  async function handleJoinStandby(l: ArboxLesson) {
    if (!props.selectedMembershipId) return
    setActionBusy((b) => ({ ...b, [l.id]: 'joining' }))
    try {
      await client.joinStandby({ schedule_id: l.id, membership_user_id: props.selectedMembershipId })
      await fetchWeek({ silent: true, highlightId: l.id })
      props.onFeedback?.('standby-joined', l)
    } catch (e) {
      errorHandler.handleApiError(e, `Waitlist "${l.box_categories?.name}"`)
    } finally {
      setActionBusy((b) => { const n = { ...b }; delete n[l.id]; return n })
    }
  }

  async function handleLeaveStandby(l: ArboxLesson) {
    const standbyId = typeof l.user_in_standby === 'number' ? l.user_in_standby : null
    if (!standbyId) return
    setActionBusy((b) => ({ ...b, [l.id]: 'leaving' }))
    try {
      await client.leaveStandby({ schedule_stand_by_id: standbyId })
      await fetchWeek({ silent: true, highlightId: l.id })
      props.onFeedback?.('standby-left', l)
    } catch (e) {
      errorHandler.handleApiError(e, `Leave waitlist "${l.box_categories?.name}"`)
    } finally {
      setActionBusy((b) => { const n = { ...b }; delete n[l.id]; return n })
    }
  }

  return (
    <div className={layoutStyles.page}>
      <div className={weeklyScheduleStyles.scheduleHeader}>
        <button className={weeklyScheduleStyles.scheduleNavBtn} title="Prev" onClick={() => setWeekAnchor((d) => addDaysLocal(d, -7))}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
        </button>
        <div className={weeklyScheduleStyles.scheduleHeaderCenter}>
          <div className={weeklyScheduleStyles.scheduleSubtitle}>{weekLabel}</div >
        </div >
        <button className={weeklyScheduleStyles.scheduleNavBtn} title="Next" onClick={() => setWeekAnchor((d) => addDaysLocal(d, 7))}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6"/></svg>
        </button>
      </div >

      <div className={props.dayView ? `${weeklyScheduleStyles.weekGrid} ${weeklyScheduleStyles.weekGridHidden}` : weeklyScheduleStyles.weekGrid}>
        {weekDays.map((d) => {
          const dayLessons = lessonsByDay[d.key] ?? []
          return (
                  <div key={d.key} className={weeklyScheduleStyles.dayColumn}>
              <div className={weeklyScheduleStyles.dayHeader}>
                <div className={weeklyScheduleStyles.dayHeaderTop}>
                  <span className={weeklyScheduleStyles.dayName}>{formatDayShort(d.date)}</span >
                  <span className={weeklyScheduleStyles.dayDate}>{d.key.slice(5)}</span >
                </div >
              </div >
              <div className={weeklyScheduleStyles.dayLessons}>
                {dayLessons.map((l) => {
                  const past = isLessonPast(l)
                  const booked = typeof l.user_booked === 'number' && l.user_booked > 0
                  const onStandby = typeof l.user_in_standby === 'number' && l.user_in_standby > 0
                  const standbyPos = typeof l.stand_by_position === 'number' ? l.stand_by_position : null
                  const regDisabled = !isRegistrationEnabled(l)
                  const isHighlighted = highlightedLessonIds.has(l.id)
                  return (
                    <LessonCard key={`${l.id}-${l.time}-${l.date}`} lesson={l} isPast={past} booked={booked} onStandby={onStandby} standbyPos={standbyPos} busy={actionBusy[l.id]} boxLabel={boxLabel(l)} coachName={coachFullName(l)} bookingsLabel={bookingsLabel(l)} waitlistLabel={waitlistLabel(l)} hasFriends={!!(friends && friends.length > 0)} friendIds={friendIds} isRegistrationDisabled={regDisabled} isInAutoSignup={props.autoSignupSet?.has(l.id)} onToggleAutoSignup={() => props.onAutoSignupToggle?.(l)} onOpenInvite={() => setInviteLesson(l)} onShowAttendees={() => setAttendeesLesson(l)} onSubscribe={() => handleSubscribe(l)} onUnsubscribe={() => setLeaveTarget(l)} onJoinStandby={() => handleJoinStandby(l)} onLeaveStandby={() => setLeaveStandbyTarget(l)} rootClassName={`${weeklyScheduleStyles.lessonRow} ${past ? weeklyScheduleStyles.lessonRowPast : ''} ${booked ? weeklyScheduleStyles.lessonRowBooked : ''} ${onStandby ? weeklyScheduleStyles.lessonRowStandby : ''} ${isHighlighted ? weeklyScheduleStyles.lessonHighlight : ''} ${regDisabled ? weeklyScheduleStyles.lessonRowDisabled : ''}`} />
                  )
                })}
                {!loading && dayLessons.length === 0 && (
                  <div className={weeklyScheduleStyles.dayEmpty}>No sessions</div>
                )}
              </div >
            </div >
          )
        })}
      </div >

      <div className={props.dayView ? `${weeklyScheduleStyles.mobileSchedule} ${weeklyScheduleStyles.mobileScheduleVisible}` : weeklyScheduleStyles.mobileSchedule} ref={swipeRef}>
        <div className={weeklyScheduleStyles.mobileDayPicker}>
          {weekDays.map((d, i) => {
            const isSelected = d.key === selectedDayKey
            const dayLessons = lessonsByDay[d.key] ?? []
            const hasAvailable = dayLessons.some(l => !isLessonPast(l))
            return (
              <button key={d.key} className={`${weeklyScheduleStyles.dayChip} ${isSelected ? weeklyScheduleStyles.dayChipSelected : ''} ${!hasAvailable && !isSelected ? weeklyScheduleStyles.dayChipEmpty : ''}`} onClick={() => setSelectedDayKey(d.key)}>
                <span className={weeklyScheduleStyles.dayChipAbbr}>{DAY_ABBR[i]}</span >
                <span className={weeklyScheduleStyles.dayChipDate}>{d.key.slice(8)}</span >
              </button>
            )
          })}
        </div >

        <div className={weeklyScheduleStyles.selectedDayCard}>
          <div className={weeklyScheduleStyles.selectedDayTitle}>
            {selectedDayKey} ({selectedLessons.length} sessions)
          </div >
              {loading ? null : selectedLessons.length ? (
            <div className={`${weeklyScheduleStyles.selectedDayList} ${weeklyScheduleStyles.mobileCardList}`}>
              {selectedLessons.map((l) => {
                  const past = isLessonPast(l)
                  const booked = typeof l.user_booked === 'number' && l.user_booked > 0
                  const onStandby = typeof l.user_in_standby === 'number' && l.user_in_standby > 0
                  const standbyPos = typeof l.stand_by_position === 'number' ? l.stand_by_position : null
                  const regDisabled = !isRegistrationEnabled(l)
                  const isHighlighted = highlightedLessonIds.has(l.id)
                  return (
                    <div key={`${l.id}-${l.time}-${l.date}`} className={`${weeklyScheduleStyles.selectedLesson} ${weeklyScheduleStyles.mobileCard} ${past ? weeklyScheduleStyles.lessonRowPast : ''} ${booked ? weeklyScheduleStyles.selectedLessonBooked : ''} ${isHighlighted ? weeklyScheduleStyles.lessonHighlight : ''} ${regDisabled ? weeklyScheduleStyles.lessonRowDisabled : ''}`}>
                      <div className={`${weeklyScheduleStyles.mobileCardInfo} ${regDisabled ? weeklyScheduleStyles.disabledText : ''}`}>
                        <div className={weeklyScheduleStyles.mobileCardTimeCol}>
                          <div className={weeklyScheduleStyles.mobileCardTime}>{l.time ? l.time.slice(0, 5) : '—'}</div>
                        </div>
                        <div className={weeklyScheduleStyles.mobileCardDetails}>
                          <div className={weeklyScheduleStyles.mobileCardClub}>{boxLabel(l)}</div>
                          <div className={weeklyScheduleStyles.mobileCardInstructorName}>{coachFullName(l)}</div>
                          <LessonInfoSection
                            lesson={l}
                            onStandby={onStandby}
                            standbyPos={standbyPos}
                            bookingsLabel={bookingsLabel(l)}
                            waitlistLabel={waitlistLabel(l)}
                            friendIds={friendIds}
                            isRegistrationDisabled={regDisabled}
                            onShowAttendees={() => setAttendeesLesson(l)}
                          />
                        </div>
                      </div>
                      {!past && (
                        <div className={weeklyScheduleStyles.lessonActions}>
                          <LessonActions
                            lesson={l}
                            booked={booked}
                            onStandby={onStandby}
                            standbyPos={standbyPos}
                            onOpenInvite={() => setInviteLesson(l)}
                            onSubscribe={() => handleSubscribe(l)}
                            onUnsubscribe={() => setLeaveTarget(l)}
                            onJoinStandby={() => handleJoinStandby(l)}
                            onLeaveStandby={() => setLeaveStandbyTarget(l)}
                            busy={actionBusy[l.id]}
                            hasFriends={!!(friends && friends.length > 0)}
                            friendIds={friendIds}
                            isRegistrationDisabled={regDisabled}
                            isInAutoSignup={props.autoSignupSet?.has(l.id)}
                            onToggleAutoSignup={() => props.onAutoSignupToggle?.(l)}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
            </div >
          ) : (
            <div className={componentStyles.muted}>No sessions found for this day.</div >
          )}
        </div >
      </div >

      {inviteLesson && friends && currentUserId && (
        <FriendInviteModal
          friends={friends}
          currentUserId={currentUserId}
          lessonLabel={`${boxLabel(inviteLesson)} at ${formatTime(inviteLesson.time)}`}
          bookedUserIds={new Set((inviteLesson.booked_users ?? []).map(u => u.id))}
          onSelect={(friendId) => {
            onInviteFriend?.(inviteLesson, friendId)
            setInviteLesson(null)
          }}
          onClose={() => setInviteLesson(null)}
        />
      )}

      {leaveTarget && (
        <ConfirmDialog
          title="Leave lesson?"
          body={<>Leave <strong>{boxLabel(leaveTarget)}</strong> on {formatLessonDateTime(leaveTarget.date, leaveTarget.time)}?</>}
          confirmLabel="Leave"
          onConfirm={() => {
            const l = leaveTarget
            setLeaveTarget(null)
            handleUnsubscribe(l)
          }}
          onClose={() => setLeaveTarget(null)}
        />
      )}

      {leaveStandbyTarget && (
        <ConfirmDialog
          title="Leave waitlist?"
          body={<>Leave the waitlist for <strong>{boxLabel(leaveStandbyTarget)}</strong> on {formatLessonDateTime(leaveStandbyTarget.date, leaveStandbyTarget.time)}?</>}
          confirmLabel="Leave"
          onConfirm={() => {
            const l = leaveStandbyTarget
            setLeaveStandbyTarget(null)
            handleLeaveStandby(l)
          }}
          onClose={() => setLeaveStandbyTarget(null)}
        />
      )}

      <LessonAttendeesDialog lesson={attendeesLesson} onClose={() => setAttendeesLesson(null)} />
    </div >
  )
}

import { useEffect, useMemo, useState } from 'react'
import { gymbystConfigured } from '../api/gymbyst'
import { useGymbystConfig } from '../lib/gymbystConfig'
import { useGymbystProgramming } from '../hooks/useGymbystProgramming'
import { GymbystWorkoutBox } from './GymbystWorkoutBox'
import { addDaysLocal, formatDayShort, formatMonthDay, startOfWeekLocal, toISODateLocalKey } from './WeekUtils'
import layoutStyles from '../styles/layout.module.css'
import weeklyScheduleStyles from '../styles/weekly_schedule.module.css'
import componentStyles from '../styles/components.module.css'
import gymbystStyles from '../styles/gymbyst.module.css'

const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * The Gymbyst programming tab: the same week-grid / day-picker shell as the
 * schedule (responsive — the grid collapses to the day picker on narrow
 * screens via the shared media queries, and `dayView` mirrors the tab-bar
 * toggle the schedule uses, so one control drives both tabs), but the
 * contents are only the published workout boxes, filtered by the membership
 * chosen in Connections.
 */
export function GymbystPage({ dayView = false }: { dayView?: boolean }) {
  const [weekAnchor, setWeekAnchor] = useState(() => new Date())
  const [selectedDayKey, setSelectedDayKey] = useState(() => toISODateLocalKey(new Date()))
  const config = useGymbystConfig()
  const configured = gymbystConfigured()
  const gymbyst = useGymbystProgramming(weekAnchor)

  const weekDays = useMemo(() => {
    const start = startOfWeekLocal(weekAnchor)
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDaysLocal(start, i)
      return { date: d, key: toISODateLocalKey(d) }
    })
  }, [weekAnchor])

  // Keep the picked day inside the displayed week when navigating.
  useEffect(() => {
    if (!weekDays.some((d) => d.key === selectedDayKey)) setSelectedDayKey(weekDays[0].key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekDays])

  const weekStart = weekDays[0]?.date
  const weekEnd = weekDays[6]?.date
  const weekLabel = weekStart && weekEnd ? `${formatMonthDay(weekStart)} - ${formatMonthDay(weekEnd)}` : ''

  const renderDayBoxes = (dayKey: string) => {
    const dayWorkouts = gymbyst.byDay[dayKey]
    if (!dayWorkouts?.length) return <div className={weeklyScheduleStyles.dayEmpty}>No programming.</div>
    return (
      <div className={gymbystStyles.list}>
        {dayWorkouts.map((w, i) => (
          <GymbystWorkoutBox key={`${w.workout_date}-${w.group_name}-${i}`} workout={w} />
        ))}
      </div>
    )
  }

  return (
    <div className={layoutStyles.page}>
      <div className={weeklyScheduleStyles.scheduleHeader}>
        <button className={weeklyScheduleStyles.scheduleNavBtn} title="Prev" onClick={() => setWeekAnchor((d) => addDaysLocal(d, -7))}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <div className={weeklyScheduleStyles.scheduleHeaderCenter}>
          <div className={weeklyScheduleStyles.scheduleSubtitle}>{weekLabel}</div>
        </div>
        <button className={weeklyScheduleStyles.scheduleNavBtn} title="Next" onClick={() => setWeekAnchor((d) => addDaysLocal(d, 7))}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </div>

      {!configured ? (
        <div className={componentStyles.muted}>
          Gymbyst programming is not configured for this environment.
        </div>
      ) : !config.enabled ? (
        <div className={componentStyles.muted}>
          Gymbyst programming is disabled. Enable it in Connections to see the week's workouts.
        </div>
      ) : gymbyst.error ? (
        <div className={componentStyles.muted}>Couldn't load programming: {gymbyst.error}</div>
      ) : !config.membershipTypeId ? (
        <div className={componentStyles.muted}>
          Choose a membership in Connections to see the week's workouts.
        </div>
      ) : (
        <>
          <div className={dayView ? `${weeklyScheduleStyles.weekGrid} ${weeklyScheduleStyles.weekGridHidden}` : weeklyScheduleStyles.weekGrid}>
            {weekDays.map((d) => (
              <div key={d.key} className={weeklyScheduleStyles.dayColumn}>
                <div className={weeklyScheduleStyles.dayHeader}>
                  <div className={weeklyScheduleStyles.dayHeaderTop}>
                    <span className={weeklyScheduleStyles.dayName}>{formatDayShort(d.date)}</span>
                    <span className={weeklyScheduleStyles.dayDate}>{d.key.slice(5)}</span>
                  </div>
                </div>
                {gymbyst.loading ? null : renderDayBoxes(d.key)}
              </div>
            ))}
          </div>

          <div className={dayView ? `${weeklyScheduleStyles.mobileSchedule} ${weeklyScheduleStyles.mobileScheduleVisible}` : weeklyScheduleStyles.mobileSchedule}>
            <div className={weeklyScheduleStyles.mobileDayPicker}>
              {weekDays.map((d, i) => {
                const isSelected = d.key === selectedDayKey
                const hasPrograms = (gymbyst.byDay[d.key]?.length ?? 0) > 0
                return (
                  <button
                    key={d.key}
                    className={`${weeklyScheduleStyles.dayChip} ${isSelected ? weeklyScheduleStyles.dayChipSelected : ''} ${!hasPrograms && !isSelected ? weeklyScheduleStyles.dayChipEmpty : ''}`}
                    onClick={() => setSelectedDayKey(d.key)}
                  >
                    <span className={weeklyScheduleStyles.dayChipAbbr}>{DAY_ABBR[i]}</span>
                    <span className={weeklyScheduleStyles.dayChipDate}>{d.key.slice(8)}</span>
                  </button>
                )
              })}
            </div>

            <div className={weeklyScheduleStyles.selectedDayCard}>
              <div className={weeklyScheduleStyles.selectedDayTitle}>
                {selectedDayKey} ({gymbyst.byDay[selectedDayKey]?.length ?? 0} workouts)
              </div>
              {gymbyst.loading ? null : renderDayBoxes(selectedDayKey)}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

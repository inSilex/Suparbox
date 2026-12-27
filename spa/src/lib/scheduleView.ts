// Schedule view mode: 'week' shows the 7-column grid; 'day' shows the
// single-day picker layout (the phone UI) on any viewport. Persisted in
// localStorage so the choice sticks across visits, like the theme.
//
// Phones (<=600px) always use the day layout regardless of this setting —
// the week grid is unusable that narrow — so the toggle is hidden there.

export type ScheduleView = 'week' | 'day'

const SCHEDULE_VIEW_STORAGE_KEY = 'suparbox.scheduleView.v1'

/** The stored choice; anything unrecognized (or storage blocked) means week. */
export function loadScheduleView(): ScheduleView {
  try {
    return localStorage.getItem(SCHEDULE_VIEW_STORAGE_KEY) === 'day' ? 'day' : 'week'
  } catch {
    return 'week'
  }
}

export function saveScheduleView(view: ScheduleView): void {
  try {
    localStorage.setItem(SCHEDULE_VIEW_STORAGE_KEY, view)
  } catch {
    // Storage unavailable (private mode, blocked cookies) — the choice
    // still applies for this session.
  }
}

/** Action label for the toggle button (it flips the view, it is not a state). */
export function scheduleViewLabel(view: ScheduleView): string {
  return view === 'week' ? 'Show one day at a time' : 'Show the full week'
}
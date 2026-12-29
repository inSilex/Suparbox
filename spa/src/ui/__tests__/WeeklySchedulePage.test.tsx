import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WeeklySchedulePage } from '../WeeklySchedulePage'
import { FakeArbox, apiError } from '../../test/fakeClient'
import * as fx from '../../test/fixtures'

function renderPage(fake: FakeArbox, props: Record<string, unknown> = {}) {
  const onError = vi.fn()
  const result = render(
    <WeeklySchedulePage
      client={fake}
      boxesId={1}
      memberships={[]}
      membershipsError={null}
      selectedMembershipId={7001}
      onMembershipChange={vi.fn()}
      onLeaveLesson={async (l) => {
        // Mirror App's wiring: the page delegates leaving to the shared
        // bookings-hook implementation.
        if (typeof l.user_booked === 'number') {
          await fake.unsubscribeFromLesson({ schedule_user_id: l.user_booked, schedule_id: l.id })
        }
      }}
      onError={onError}
      {...props}
    />
  )
  return { ...result, onError }
}

/** Scope queries to the desktop week grid so mobile duplicates don't confuse counts. */
function grid(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('[class*="weekGrid"]')
  if (!el) throw new Error('week grid not found')
  return el
}

function rowIn(el: HTMLElement, lessonName: string): HTMLElement {
  const rows = Array.from(el.querySelectorAll<HTMLElement>('[class*="lessonRow"]'))
  const row = rows.find((r) => r.textContent?.includes(lessonName))
  if (!row) throw new Error(`row for "${lessonName}" not found`)
  return row
}

describe('WeeklySchedulePage — data states', () => {
  it('renders lessons for the week with category, coach and time', async () => {
    const fake = new FakeArbox([fx.joinable({ time: '07:00' })])
    const { container } = renderPage(fake)
    const g = grid(container)
    expect(await within(g).findByText('Joinable Class')).toBeInTheDocument()
    expect(within(g).getByText('Dan Levi')).toBeInTheDocument()
    expect(within(g).getByText('07:00')).toBeInTheDocument()
    expect(fake.scheduleBetweenDates).toHaveBeenCalled()
  })

  it('marks days without lessons with an empty-day cell', async () => {
    const fake = new FakeArbox([fx.joinable({ time: '07:00' })])
    const { container } = renderPage(fake)
    const g = grid(container)
    await within(g).findByText('Joinable Class')
    const emptyCells = Array.from(g.querySelectorAll('[class*="dayEmpty"]'))
    // One lesson lands on a single day; the other six days get the placeholder.
    expect(emptyCells).toHaveLength(6)
    expect(emptyCells[0]).toHaveTextContent('No sessions')
  })

  it('renders all lesson states side by side', async () => {
    const fake = new FakeArbox([fx.joinable(), fx.full(), fx.booked(), fx.onStandby(), fx.past()])
    const { container } = renderPage(fake)
    const g = grid(container)
    expect(await within(g).findByText('Joinable Class')).toBeInTheDocument()
    expect(within(g).getByText('Full Class')).toBeInTheDocument()
    expect(within(g).getByText('Booked Class')).toBeInTheDocument()
    expect(within(g).getByText('Standby Class')).toBeInTheDocument()
    expect(within(g).getByText('Past Class')).toBeInTheDocument()
  })

  it('dayView prop swaps the week grid for the single-day layout', async () => {
    const fake = new FakeArbox([fx.joinable({ time: '07:00' })])
    const { container } = renderPage(fake, { dayView: true })
    const gridEl = container.querySelector<HTMLElement>('[class*="weekGrid"]')
    const mobile = container.querySelector<HTMLElement>('[class*="mobileSchedule"]')
    expect(gridEl?.className).toContain('weekGridHidden')
    expect(mobile?.className).toContain('mobileScheduleVisible')
    // The day-picker layout carries the lessons.
    expect(await within(mobile!).findByText('Joinable Class')).toBeInTheDocument()
  })

  it('occupancy is clickable in the per-day view and opens the attendees dialog', async () => {
    const fake = new FakeArbox([fx.joinable({
      time: '07:00',
      booked_users: [{ id: 9001, first_name: 'Maya', last_name: 'Cohen', full_name: 'Maya Cohen', image: null, is_user: false }],
    })])
    const { container } = renderPage(fake, { dayView: true })
    const mobile = container.querySelector<HTMLElement>('[class*="mobileSchedule"]')!
    const occupancy = await within(mobile).findByText('3 / 10')
    await userEvent.click(occupancy)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Maya Cohen')).toBeInTheDocument()
  })

  it('surfaces schedule fetch failures through the onError toast channel', async () => {
    const fake = new FakeArbox([])
    fake.scheduleBetweenDates.mockRejectedValue({ status: 500, url: 'https://mock.local/x' })
    const { container, onError } = renderPage(fake)
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(expect.stringContaining('HTTP 500'), 'Load schedule')
    })
    expect(container.querySelector('[class*="weekGrid"]')).toBeInTheDocument()
  })

  it('empty week shows the empty-day message and 7 day chips', async () => {
    const fake = new FakeArbox([])
    const { container } = renderPage(fake)
    expect(await screen.findByText('No sessions found for this day.')).toBeInTheDocument()
    const picker = container.querySelector('[class*="mobileDayPicker"]')
    expect(picker).not.toBeNull()
    expect(picker!.querySelectorAll('button')).toHaveLength(7)
  })

  it('filters lessons by location', async () => {
    const downtown = fx.joinable({ id: 2001, box_categories: { name: 'Downtown Class' }, locations_box: { id: 1, location: 'Downtown' } })
    const north = fx.joinable({ id: 2002, box_categories: { name: 'North Class' }, locations_box: { id: 2, location: 'North' } })
    const fake = new FakeArbox([downtown, north])
    const { container } = renderPage(fake, { filterLocationId: 2 })
    const g = grid(container)
    expect(await within(g).findByText('North Class')).toBeInTheDocument()
    expect(within(g).queryByText('Downtown Class')).not.toBeInTheDocument()
  })

  it('does not render lessons whose status is not active', async () => {
    const active = fx.joinable({ id: 3001, box_categories: { name: 'Active Class' } })
    const cancelled = fx.joinable({ id: 3002, box_categories: { name: 'Cancelled Class' }, status: 'cancelled' })
    const fake = new FakeArbox([active, cancelled])
    const { container } = renderPage(fake)
    const g = grid(container)
    expect(await within(g).findByText('Active Class')).toBeInTheDocument()
    expect(within(g).queryByText('Cancelled Class')).not.toBeInTheDocument()
  })
})

describe('WeeklySchedulePage — interactions', () => {
  it('Join subscribes and the lesson flips to Leave', async () => {
    const fake = new FakeArbox([fx.joinable()])
    const onFeedback = vi.fn()
    const { container } = renderPage(fake, { onFeedback })
    const g = grid(container)
    await within(g).findByText('Joinable Class')

    await userEvent.click(within(rowIn(g, 'Joinable Class')).getByRole('button', { name: 'Join' }))

    await waitFor(() => {
      expect(fake.subscribeToLesson).toHaveBeenCalledWith({ schedule_id: 1001, membership_user_id: 7001 })
    })
    await waitFor(() => {
      expect(onFeedback).toHaveBeenCalledWith('subscribed', expect.objectContaining({ id: 1001 }))
    })
    await waitFor(() => {
      expect(within(rowIn(g, 'Joinable Class')).getByRole('button', { name: 'Leave' })).toBeInTheDocument()
    })
  })

  it('Join failure surfaces the server message with context', async () => {
    const fake = new FakeArbox([fx.joinable()])
    fake.subscribeToLesson.mockRejectedValue(apiError(400, 'This class is full. Join the standby list instead.'))
    const { container, onError } = renderPage(fake)
    const g = grid(container)
    await within(g).findByText('Joinable Class')

    await userEvent.click(within(rowIn(g, 'Joinable Class')).getByRole('button', { name: 'Join' }))

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        'This class is full. Join the standby list instead.',
        'Join "Joinable Class"'
      )
    })
  })

  it('Leave unsubscribes with the schedule-user id', async () => {
    const fake = new FakeArbox([fx.booked()])
    const onFeedback = vi.fn()
    const { container } = renderPage(fake, { onFeedback })
    const g = grid(container)
    await within(g).findByText('Booked Class')

    await userEvent.click(within(rowIn(g, 'Booked Class')).getByRole('button', { name: 'Leave' }))

    // the confirmation dialog sits in front; its Leave confirms
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))

    await waitFor(() => {
      // real-API semantics: schedule_user_id is the user_booked value
      expect(fake.unsubscribeFromLesson).toHaveBeenCalledWith({ schedule_user_id: 501003, schedule_id: 1003 })
    })
    await waitFor(() => {
      expect(onFeedback).toHaveBeenCalledWith('unsubscribed', expect.objectContaining({ id: 1003 }))
    })
    await waitFor(() => {
      expect(within(rowIn(g, 'Booked Class')).getByRole('button', { name: 'Join' })).toBeInTheDocument()
    })
  })

  it('Leave failure surfaces the error and fires no success feedback', async () => {
    const fake = new FakeArbox([fx.booked()])
    const onFeedback = vi.fn()
    const { container, onError } = renderPage(fake, {
      onLeaveLesson: async () => {
        throw apiError(400, 'Too late to cancel. Please contact the studio.')
      },
      onFeedback,
    })
    const g = grid(container)
    await within(g).findByText('Booked Class')

    await userEvent.click(within(rowIn(g, 'Booked Class')).getByRole('button', { name: 'Leave' }))

    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        'Too late to cancel. Please contact the studio.',
        'Leave "Booked Class"'
      )
    })
    expect(onFeedback).not.toHaveBeenCalled()
  })

  it('cancelling the leave dialog does not unsubscribe', async () => {
    const fake = new FakeArbox([fx.booked()])
    const { container } = renderPage(fake)
    const g = grid(container)
    await within(g).findByText('Booked Class')
    await userEvent.click(within(rowIn(g, 'Booked Class')).getByRole('button', { name: 'Leave' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(fake.unsubscribeFromLesson).not.toHaveBeenCalled()
  })

  it('Waitlist on a full lesson joins standby and shows Pending', async () => {
    const fake = new FakeArbox([fx.full()])
    const onFeedback = vi.fn()
    const { container } = renderPage(fake, { onFeedback })
    const g = grid(container)
    await within(g).findByText('Full Class')

    await userEvent.click(within(rowIn(g, 'Full Class')).getByRole('button', { name: 'Waitlist' }))

    await waitFor(() => {
      expect(fake.joinStandby).toHaveBeenCalledWith({ schedule_id: 1002, membership_user_id: 7001 })
    })
    await waitFor(() => {
      expect(onFeedback).toHaveBeenCalledWith('standby-joined', expect.objectContaining({ id: 1002 }))
    })
    await waitFor(() => {
      expect(within(rowIn(g, 'Full Class')).getByRole('button', { name: 'Pending' })).toBeInTheDocument()
    })
  })

  it('Pending lesson leaves the waitlist with the standby entry id', async () => {
    const fake = new FakeArbox([fx.onStandby()])
    const onFeedback = vi.fn()
    const { container } = renderPage(fake, { onFeedback })
    const g = grid(container)
    await within(g).findByText('Standby Class')

    await userEvent.click(within(rowIn(g, 'Standby Class')).getByRole('button', { name: 'Pending' }))

    // Leaving the waitlist goes through a confirmation dialog first.
    await screen.findByText('Leave waitlist?')
    expect(fake.leaveStandby).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }))

    await waitFor(() => {
      expect(fake.leaveStandby).toHaveBeenCalledWith({ schedule_stand_by_id: 601004 })
    })
    await waitFor(() => {
      expect(onFeedback).toHaveBeenCalledWith('standby-left', expect.objectContaining({ id: 1004 }))
    })
    await waitFor(() => {
      expect(within(rowIn(g, 'Standby Class')).getByRole('button', { name: 'Waitlist' })).toBeInTheDocument()
    })
  })

  it('429 on Join surfaces the rate-limit message', async () => {
    const fake = new FakeArbox([fx.joinable()])
    fake.subscribeToLesson.mockRejectedValue(apiError(429, 'slow down'))
    const { container, onError } = renderPage(fake)
    const g = grid(container)
    await within(g).findByText('Joinable Class')
    await userEvent.click(within(rowIn(g, 'Joinable Class')).getByRole('button', { name: 'Join' }))
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        'Too many requests. Please wait a moment and try again.',
        'Join "Joinable Class"'
      )
    })
  })

  it('locked lesson cannot be joined but can be toggled for auto-signup', async () => {
    // The locked fixture's Saturday-night fallback puts the lesson at 23:59
    // today; between 22:59–23:59 the 1h registration window is open and the
    // button renders "Join" instead of "Locked". Pin the clock to 10:00 today
    // so the fixture's invariant holds at any run time. (Date only — real
    // timers stay intact for userEvent/waitFor.)
    vi.useFakeTimers({ toFake: ['Date'] })
    const now = new Date()
    vi.setSystemTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0))
    try {
      const onAutoSignupToggle = vi.fn()
      const fake = new FakeArbox([fx.locked()])
      const { container } = renderPage(fake, { onAutoSignupToggle })
      const g = grid(container)
      await within(g).findByText('Locked Class')

      const row = rowIn(g, 'Locked Class')
      expect(within(row).getByRole('button', { name: 'Locked' })).toBeDisabled()
      await userEvent.click(within(row).getByRole('button', { name: 'Auto' }))
      expect(onAutoSignupToggle).toHaveBeenCalledOnce()
      expect(fake.subscribeToLesson).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
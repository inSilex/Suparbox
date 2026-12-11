import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LessonCard } from '../LessonCard'
import * as fx from '../../test/fixtures'
import type { ArboxLesson } from '../../api/types'

function baseProps(lesson: ArboxLesson, overrides: Record<string, unknown> = {}) {
  return {
    lesson,
    isPast: lesson.past === 1,
    booked: typeof lesson.user_booked === 'number' && lesson.user_booked > 0,
    onStandby: typeof lesson.user_in_standby === 'number' && lesson.user_in_standby > 0,
    standbyPos: lesson.stand_by_position ?? null,
    busy: null,
    boxLabel: lesson.box_categories?.name ?? 'Club',
    coachName: lesson.coach?.full_name ?? 'Instructor',
    bookingsLabel: `${lesson.registered} / ${lesson.max_users}`,
    waitlistLabel: (lesson.schedule_stand_by?.length ?? 0) > 0 ? `+${lesson.schedule_stand_by!.length} waiting` : null,
    hasFriends: false,
    friendIds: new Set<number>(),
    isRegistrationDisabled: false,
    onToggleAutoSignup: undefined,
    isInAutoSignup: false,
    onSubscribe: vi.fn(),
    onUnsubscribe: vi.fn(),
    onJoinStandby: vi.fn(),
    onLeaveStandby: vi.fn(),
    onOpenInvite: vi.fn(),
    ...overrides,
  }
}

function button(name: string | RegExp) {
  return screen.getByRole('button', { name })
}

describe('LessonCard — action states', () => {
  it('joinable lesson shows Join and fires onSubscribe', async () => {
    const props = baseProps(fx.joinable())
    render(<LessonCard {...props} />)
    const btn = button('Join')
    expect(btn).toBeEnabled()
    await userEvent.click(btn)
    expect(props.onSubscribe).toHaveBeenCalledOnce()
  })

  it('full lesson shows Waitlist and fires onJoinStandby', async () => {
    const props = baseProps(fx.full())
    render(<LessonCard {...props} />)
    await userEvent.click(button('Waitlist'))
    expect(props.onJoinStandby).toHaveBeenCalledOnce()
  })

  it('booked lesson shows Leave and fires onUnsubscribe', async () => {
    const props = baseProps(fx.booked())
    render(<LessonCard {...props} />)
    await userEvent.click(button('Leave'))
    expect(props.onUnsubscribe).toHaveBeenCalledOnce()
  })

  it('booked lesson with friends also shows Invite', async () => {
    const props = baseProps(fx.booked(), { hasFriends: true })
    render(<LessonCard {...props} />)
    await userEvent.click(button('Invite'))
    expect(props.onOpenInvite).toHaveBeenCalledOnce()
    expect(button('Leave')).toBeInTheDocument()
  })

  it('standby lesson shows Pending and fires onLeaveStandby', async () => {
    const props = baseProps(fx.onStandby())
    render(<LessonCard {...props} />)
    // waitlist position info is shown
    expect(screen.getByText(/Waitlist position #2/)).toBeInTheDocument()
    await userEvent.click(button('Pending'))
    expect(props.onLeaveStandby).toHaveBeenCalledOnce()
  })

  it('past lesson renders no action buttons', () => {
    render(<LessonCard {...baseProps(fx.past())} />)
    expect(screen.queryByRole('button', { name: /^Join$/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Leave$/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Waitlist$/ })).not.toBeInTheDocument()
  })

  it('shows bookings count label', () => {
    render(<LessonCard {...baseProps(fx.joinable({ registered: 3, max_users: 10 }))} />)
    expect(screen.getByText('3 / 10')).toBeInTheDocument()
  })

  it('shows waitlist count label', () => {
    render(<LessonCard {...baseProps(fx.onStandby())} />)
    expect(screen.getByText(/\+1 waiting/)).toBeInTheDocument()
  })
})

describe('LessonCard — busy states', () => {
  it('subbing shows Joining… and disables the button', () => {
    render(<LessonCard {...baseProps(fx.joinable(), { busy: 'subbing' })} />)
    const btn = button(/Joining…/)
    expect(btn).toBeDisabled()
  })

  it('unsubbing shows Leaving… and disables the button', () => {
    render(<LessonCard {...baseProps(fx.booked(), { busy: 'unsubbing' })} />)
    expect(button(/Leaving…/)).toBeDisabled()
  })

  it('joining shows Joining… and disables the button', () => {
    render(<LessonCard {...baseProps(fx.full(), { busy: 'joining' })} />)
    expect(button(/Joining…/)).toBeDisabled()
  })

  it('leaving shows Leaving… and disables the button', () => {
    render(<LessonCard {...baseProps(fx.onStandby(), { busy: 'leaving' })} />)
    expect(button(/Leaving…/)).toBeDisabled()
  })
})

describe('LessonCard — registration disabled (locked)', () => {
  it('joinable-but-locked shows Locked, disabled, plus Auto button', async () => {
    const onToggleAutoSignup = vi.fn()
    render(
      <LessonCard
        {...baseProps(fx.locked(), {
          isRegistrationDisabled: true,
          onToggleAutoSignup,
        })}
      />
    )
    const lockBtn = button('Locked')
    expect(lockBtn).toBeDisabled()
    await userEvent.click(button('Auto'))
    expect(onToggleAutoSignup).toHaveBeenCalledOnce()
  })

  it('auto-signup active state is reflected on the Auto button', () => {
    const { container } = render(
      <LessonCard
        {...baseProps(fx.locked(), { isRegistrationDisabled: true, isInAutoSignup: true, onToggleAutoSignup: vi.fn() })}
      />
    )
    const autoBtn = button('Auto')
    // active styling is applied via a css-module class containing "btnAutoSignupActive"
    expect(autoBtn.className).toMatch(/btnAutoSignupActive/)
    // note: the lessonRowDisabled class is applied by the parent page via rootClassName,
    // not by LessonCard itself — covered in WeeklySchedulePage tests
    void container
  })
})
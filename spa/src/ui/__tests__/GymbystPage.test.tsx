import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { GymbystWeekResponse } from '@shared/gymbyst'

const mocks = vi.hoisted(() => ({ configured: true, fetch: vi.fn() }))
vi.mock('../../api/gymbyst', () => ({
  gymbystConfigured: () => mocks.configured,
  fetchGymbystWeek: (date?: string) => mocks.fetch(date),
  fetchGymbystWeekCached: (anchor: Date) => mocks.fetch(toISODateLocalKey(anchor)),
  clearGymbystWeekCache: () => {},
}))

import { GymbystPage } from '../GymbystPage'
import { saveGymbystConfig } from '../../lib/gymbystConfig'
import { clearGymbystWeekCache } from '../../api/gymbyst'
import { addDaysLocal, startOfWeekLocal, toISODateLocalKey } from '../../ui/WeekUtils'

const WEEK: GymbystWeekResponse = {
  week_start: '2026-12-27',
  week_end: '2027-01-02',
  workouts: [
    {
      workout_date: toISODateLocalKey(addDaysLocal(startOfWeekLocal(new Date()), 0)),
      group_name: 'WOD',
      group_color: '#EF4444',
      group_description: '',
      membership_types: [{ id: 'mt-1', name: 'Unlimited' }],
      name: 'WOD',
      description: 'EMOM 20',
    },
    {
      workout_date: toISODateLocalKey(addDaysLocal(startOfWeekLocal(new Date()), 1)),
      group_name: 'Strength',
      group_color: '#3B82F6',
      group_description: '',
      membership_types: [{ id: 'mt-1', name: 'Unlimited' }],
      name: '',
      description: 'Back squat 5x5',
    },
  ],
}

beforeEach(() => {
  mocks.configured = true
  mocks.fetch.mockReset()
  localStorage.clear()
  clearGymbystWeekCache()
})

describe('GymbystPage', () => {
  it('points to Connections while the integration is disabled', () => {
    render(<GymbystPage />)
    expect(screen.getByText(/disabled. Enable it in Connections/)).toBeInTheDocument()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('notes the missing configuration when no endpoint is compiled in', () => {
    mocks.configured = false
    saveGymbystConfig({ enabled: true, membershipTypeId: null })
    render(<GymbystPage />)
    expect(screen.getByText(/not configured for this environment/)).toBeInTheDocument()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('shows the workout boxes per day once enabled', async () => {
    mocks.fetch.mockResolvedValue(WEEK)
    saveGymbystConfig({ enabled: true, membershipTypeId: 'mt-1' })
    render(<GymbystPage />)

    await waitFor(() => expect(mocks.fetch).toHaveBeenCalled())
    // Week grid: both workouts of the week are listed (the day-view tree is
    // also in the DOM, so matches can repeat across the two layouts).
    expect((await screen.findAllByText('WOD')).length).toBeGreaterThan(0)
    expect((screen.getAllByText('Strength')).length).toBeGreaterThan(0)
    // …and the responsive day picker offers all seven days.
    const chips = document.querySelectorAll('button[class*="dayChip"]')
    expect(chips).toHaveLength(7)
  })

  it('asks for a membership choice when none is selected', async () => {
    mocks.fetch.mockResolvedValue(WEEK)
    saveGymbystConfig({ enabled: true, membershipTypeId: null })
    render(<GymbystPage />)
    expect(await screen.findByText(/Choose a membership in Connections/)).toBeInTheDocument()
    expect(mocks.fetch).toHaveBeenCalled()
  })

  it('picks the day in the day view', async () => {
    mocks.fetch.mockResolvedValue(WEEK)
    saveGymbystConfig({ enabled: true, membershipTypeId: 'mt-1' })
    render(<GymbystPage />)
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalled())
    // Expanded boxes render the group name and (here) a workout title that
    // both say "WOD", across both view layouts.
    await screen.findAllByText('WOD')

    const chips = Array.from(document.querySelectorAll('button[class*="dayChip"]')) as HTMLElement[]
    await userEvent.click(chips[1])
    const mondayKey = toISODateLocalKey(addDaysLocal(startOfWeekLocal(new Date()), 1))
    expect(screen.getByText(`${mondayKey} (1 workouts)`)).toBeInTheDocument()
  })

  it('surfaces a load failure', async () => {
    mocks.fetch.mockRejectedValue(new Error('boom'))
    saveGymbystConfig({ enabled: true, membershipTypeId: null })
    render(<GymbystPage />)
    expect(await screen.findByText(/Couldn't load programming/)).toBeInTheDocument()
  })
})

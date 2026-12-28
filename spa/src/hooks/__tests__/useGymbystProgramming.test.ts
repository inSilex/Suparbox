import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import type { GymbystWeekResponse } from '@shared/gymbyst'

const fetchGymbystWeek = vi.fn()
vi.mock('../../api/gymbyst', () => ({
  gymbystConfigured: () => true,
  fetchGymbystWeek: (date?: string) => fetchGymbystWeek(date),
  fetchGymbystWeekCached: (anchor: Date) => fetchGymbystWeek(toISODateLocalKey(anchor)),
  clearGymbystWeekCache: () => {},
}))

import { useGymbystProgramming } from '../useGymbystProgramming'
import { saveGymbystConfig } from '../../lib/gymbystConfig'
import { toISODateLocalKey } from '../../ui/WeekUtils'

const WEEK: GymbystWeekResponse = {
  week_start: '2026-12-27',
  week_end: '2027-01-02',
  workouts: [
    {
      workout_date: '2026-12-27',
      group_name: 'WOD',
      group_color: '#EF4444',
      group_description: '',
      membership_types: [
        { id: 'mt-downtown', name: 'Downtown' },
        { id: 'mt-haifa', name: 'Haifa' },
      ],
      name: 'WOD',
      description: 'EMOM 20',
    },
    {
      workout_date: '2026-12-28',
      group_name: 'Strength',
      group_color: '#3B82F6',
      group_description: '',
      membership_types: [{ id: 'mt-downtown', name: 'Downtown' }],
      name: '',
      description: 'Back squat 5x5',
    },
  ],
}

// The hook caches loaded weeks module-levelly (keyed by the local Sunday),
// so each test that expects a fetch uses a different anchor week.
const ANCHOR_1 = new Date(2026, 11, 30) // Wed → week of Dec 27
const ANCHOR_2 = new Date(2027, 0, 6) // Wed → week of Jan 3
const ANCHOR_3 = new Date(2027, 0, 13) // Wed → week of Jan 10
const ANCHOR_4 = new Date(2027, 0, 20) // Wed → week of Jan 17

beforeEach(() => {
  fetchGymbystWeek.mockReset()
  localStorage.clear()
})

describe('useGymbystProgramming', () => {
  it('stays inert while the integration is disabled', () => {
    const { result } = renderHook(() => useGymbystProgramming(ANCHOR_1))
    expect(result.current.enabled).toBe(false)
    expect(result.current.workouts).toEqual([])
    expect(result.current.byDay).toEqual({})
    expect(fetchGymbystWeek).not.toHaveBeenCalled()
  })

  it('pulls the anchor week and groups workouts by day once enabled', async () => {
    fetchGymbystWeek.mockResolvedValue(WEEK)
    saveGymbystConfig({ enabled: true, membershipTypeId: 'mt-downtown' })

    const { result } = renderHook(() => useGymbystProgramming(ANCHOR_1))
    expect(result.current.enabled).toBe(true)
    await waitFor(() => expect(result.current.workouts).toHaveLength(2))

    expect(fetchGymbystWeek).toHaveBeenCalledWith('2026-12-30')
    expect(Object.keys(result.current.byDay)).toEqual(['2026-12-27', '2026-12-28'])
    expect(result.current.byDay['2026-12-27'][0].group_name).toBe('WOD')
  })

  it('filters by the chosen membership type without refetching', async () => {
    fetchGymbystWeek.mockResolvedValue(WEEK)
    saveGymbystConfig({ enabled: true, membershipTypeId: 'mt-haifa' })

    const { result, rerender } = renderHook(() => useGymbystProgramming(ANCHOR_3))
    await waitFor(() => expect(result.current.workouts).toHaveLength(1))
    expect(result.current.workouts[0].group_name).toBe('WOD')

    // Switching membership re-filters client-side — no second request.
    act(() => {
      saveGymbystConfig({ enabled: true, membershipTypeId: 'mt-downtown' })
    })
    rerender()
    await waitFor(() => expect(result.current.workouts).toHaveLength(2))
    expect(fetchGymbystWeek).toHaveBeenCalledTimes(1)
  })

  it('shows nothing until a membership is chosen', async () => {
    fetchGymbystWeek.mockResolvedValue(WEEK)
    saveGymbystConfig({ enabled: true, membershipTypeId: null })

    const { result } = renderHook(() => useGymbystProgramming(ANCHOR_4))
    await waitFor(() => expect(fetchGymbystWeek).toHaveBeenCalled())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.workouts).toEqual([])
    expect(result.current.byDay).toEqual({})
  })

  it('goes empty when the request fails', async () => {
    fetchGymbystWeek.mockRejectedValue(new Error('boom'))
    saveGymbystConfig({ enabled: true, membershipTypeId: null })

    const { result } = renderHook(() => useGymbystProgramming(ANCHOR_2))
    await waitFor(() => expect(fetchGymbystWeek).toHaveBeenCalled())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.workouts).toEqual([])
    expect(result.current.byDay).toEqual({})
  })
})

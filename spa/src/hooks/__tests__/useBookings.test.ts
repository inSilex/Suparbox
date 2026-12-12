// Regression tests for the false-success bug: leaving a lesson from the
// Bookings view went through useBookings, which swallowed API errors — the
// caller's .then() showed "Left …" even when the server rejected the leave
// (e.g. the mock's "Trap: Cannot Cancel" lesson). The hook must rethrow.
import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useBookings } from '../useBookings'
import { apiError } from '../../test/fakeClient'
import * as fx from '../../test/fixtures'

describe('useBookings — leaving a lesson', () => {
  it('extracts the schedule-user id from the lesson and resolves on success', async () => {
    const client = { unsubscribeFromLesson: vi.fn().mockResolvedValue({ data: {} }) } as any
    const { result } = renderHook(() => useBookings(client))
    await expect(result.current.unsubscribeFromLesson(fx.booked() as any)).resolves.toBeUndefined()
    // real-API semantics: schedule_user_id is the user_booked value
    expect(client.unsubscribeFromLesson).toHaveBeenCalledWith({ schedule_user_id: 501003, schedule_id: 1003 })
  })

  it('rejects when the API fails, so callers surface the error (no false success toast)', async () => {
    const client = { unsubscribeFromLesson: vi.fn().mockRejectedValue(apiError(400, 'Too late to cancel.')) } as any
    const { result } = renderHook(() => useBookings(client))
    await expect(result.current.unsubscribeFromLesson(fx.booked() as any)).rejects.toMatchObject({ status: 400 })
  })

  it('no-ops for a lesson the user is not booked to', async () => {
    const client = { unsubscribeFromLesson: vi.fn() } as any
    const { result } = renderHook(() => useBookings(client))
    await result.current.unsubscribeFromLesson(fx.joinable() as any)
    expect(client.unsubscribeFromLesson).not.toHaveBeenCalled()
  })
})
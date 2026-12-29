import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchGymbystWeekCached, clearGymbystWeekCache } from '../gymbyst'

const WEEK = { week_start: '2026-12-27', week_end: '2027-01-02', workouts: [] }
const ANCHOR = new Date(2026, 11, 28, 12)

function okResponse() {
  return { ok: true, json: async () => WEEK }
}

describe('gymbyst week fetch retry policy', () => {
  beforeEach(() => {
    clearGymbystWeekCache()
    vi.unstubAllGlobals()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('retries with backoff and resolves when a later attempt succeeds', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(okResponse() as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)

    const promise = fetchGymbystWeekCached(ANCHOR)
    await vi.advanceTimersByTimeAsync(1_000) // first backoff
    await vi.advanceTimersByTimeAsync(3_000) // second backoff

    await expect(promise).resolves.toEqual(WEEK)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('gives up after the configured attempts and lets a later call retry', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) } as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)

    const first = fetchGymbystWeekCached(ANCHOR).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await first).toBeInstanceOf(Error)
    expect(fetchMock).toHaveBeenCalledTimes(3)

    // The failed week is not cached, so a subsequent call starts fresh.
    const second = fetchGymbystWeekCached(ANCHOR).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(await second).toBeInstanceOf(Error)
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('shares one in-flight (retrying) request between concurrent callers', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(okResponse() as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)

    const a = fetchGymbystWeekCached(ANCHOR)
    const b = fetchGymbystWeekCached(ANCHOR)
    await vi.advanceTimersByTimeAsync(1_000)

    await expect(a).resolves.toEqual(WEEK)
    await expect(b).resolves.toEqual(WEEK)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
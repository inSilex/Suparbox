import { describe, it, expect, beforeAll } from 'vitest'
import { resetMock, weekLessons, MOCK_URL } from '../test/helpers'

describe('mock server + client smoke', () => {
  beforeAll(resetMock)

  it('mock server is reachable and resets', async () => {
    await resetMock()
    const res = await fetch(`${MOCK_URL}/api/v2/whiteLabel/properties`, { method: 'POST' })
    expect(res.ok).toBe(true)
  })

  it('fetch works in the test environment', () => {
    expect(typeof fetch).toBe('function')
  })

  it('returns lessons for the current week', async () => {
    const lessons = await weekLessons()
    expect(lessons.length).toBeGreaterThan(0)
    expect(lessons.every((l) => l.status === 'active')).toBe(true)
  })
})
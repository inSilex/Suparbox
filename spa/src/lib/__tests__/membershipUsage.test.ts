import { describe, it, expect } from 'vitest'
import { usageLines } from '../membershipUsage'

const item = {
  id: 7003,
  leftUnit: 5,
  totalSessions: 9,
  displayedEndDate: '2026-12-31',
  frequencyDetails: { start: '2026-12-01', end: '2026-12-31', frequency: 9, total_frequency: 9 },
}

describe('usageLines', () => {
  it('interpolates the server translation strings when provided', () => {
    const out = usageLines(item, {
      bookingsLeft: '{{leftUnit}} bookings remaining out of {{totalSessions}}',
      bookingsLeftOnly: 'valid until {{endDate}}',
    })
    expect(out.primary).toBe('5 bookings remaining out of 9')
    expect(out.secondary).toBe('Valid until Dec 31, 2026')
  })

  it('falls back to built-in copy when the server strings are unavailable', () => {
    const out = usageLines(item, null)
    expect(out.primary).toBe('5 of 9 lessons left this month')
    expect(out.secondary).toBe('Valid until Dec 31, 2026')
  })

  it('renders nothing without quota data (e.g. an unlimited membership)', () => {
    expect(usageLines(null, null)).toEqual({ primary: null, secondary: null })
    expect(usageLines({ id: 7001 }, null)).toEqual({ primary: null, secondary: null })
    expect(usageLines({ id: 7001, leftUnit: 0, totalSessions: null }, null)).toEqual({ primary: null, secondary: null })
  })

  it('falls back to frequencyDetails.end when displayedEndDate is missing', () => {
    const out = usageLines({ id: 1, leftUnit: 2, totalSessions: 4, frequencyDetails: { end: '2026-11-30' } }, null)
    expect(out.primary).toBe('2 of 4 lessons left this month')
    expect(out.secondary).toBe('Valid until Nov 30, 2026')
  })

  it('formats dates without timezone drift', () => {
    const out = usageLines({ id: 1, displayedEndDate: '2026-01-05' }, null)
    expect(out.secondary).toBe('Valid until Jan 5, 2026')
  })
})
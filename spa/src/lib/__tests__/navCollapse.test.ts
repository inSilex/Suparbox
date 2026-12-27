import { describe, it, expect } from 'vitest'
import { nextCollapseCount } from '../navCollapse'

const base = {
  slack: 100,
  slackIfExpanded: Number.POSITIVE_INFINITY,
  collapsedCount: 0,
  itemCount: 3,
}

describe('nextCollapseCount', () => {
  it('collapses one more selector while the bar overflows', () => {
    expect(nextCollapseCount({ ...base, slack: -21 })).toBe(1)
    expect(nextCollapseCount({ ...base, slack: -21, collapsedCount: 2 })).toBe(3)
  })

  it('stops collapsing at the item count', () => {
    expect(nextCollapseCount({ ...base, slack: -500, collapsedCount: 3 })).toBeNull()
  })

  it('re-expands when the candidate fits with room to spare', () => {
    // Re-expanding would leave 122px of slack → fits with the 1px margin
    // to spare.
    expect(nextCollapseCount({ ...base, collapsedCount: 2, slackIfExpanded: 122 })).toBe(1)
    expect(nextCollapseCount({ ...base, collapsedCount: 1, slackIfExpanded: 1 })).toBe(0)
  })

  it('keeps the current count when re-expansion would overflow or fit too snugly', () => {
    expect(nextCollapseCount({ ...base, collapsedCount: 1, slackIfExpanded: -30 })).toBeNull()
    // Exactly flush (no room to spare) stays put — sub-pixel flapping guard.
    expect(nextCollapseCount({ ...base, collapsedCount: 1, slackIfExpanded: 0 })).toBeNull()
  })

  it('stays put when everything fits and nothing is collapsed', () => {
    expect(nextCollapseCount(base)).toBeNull()
    expect(nextCollapseCount({ ...base, slack: 0 })).toBeNull()
  })
})
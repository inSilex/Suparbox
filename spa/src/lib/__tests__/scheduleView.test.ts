import { describe, it, expect, beforeEach } from 'vitest'
import { loadScheduleView, saveScheduleView, scheduleViewLabel } from '../scheduleView'

const KEY = 'suparbox.scheduleView.v1'

describe('scheduleView', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults to the week view', () => {
    expect(loadScheduleView()).toBe('week')
  })

  it('round-trips the stored choice', () => {
    saveScheduleView('day')
    expect(localStorage.getItem(KEY)).toBe('day')
    expect(loadScheduleView()).toBe('day')
    saveScheduleView('week')
    expect(loadScheduleView()).toBe('week')
  })

  it('falls back to week on unrecognized storage values', () => {
    localStorage.setItem(KEY, 'grid')
    expect(loadScheduleView()).toBe('week')
  })

  it('labels the action the button performs, not the current state', () => {
    expect(scheduleViewLabel('week')).toBe('Show one day at a time')
    expect(scheduleViewLabel('day')).toBe('Show the full week')
  })
})